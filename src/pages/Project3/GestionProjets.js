import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { collection, getDocs, doc, updateDoc, writeBatch, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import BackToHome from "../../Components/shared/BackToHome";
import BordereauEditor from "./BordereauEditor";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const FIELDS = [
  { key: "name", label: "Nom du projet", type: "text" },
  { key: "description", label: "Description", type: "textarea" },
  { key: "entreprise", label: "Nom de l'entreprise", type: "text" },
  { key: "banque", label: "Maître d'ouvrage (MO)", type: "text" },
  { key: "dateDebut", label: "Date de début", type: "date" },
  { key: "delaiJours", label: "Délai d'exécution (jours)", type: "number" },
];


const toIso = (d) => d.toISOString().slice(0, 10);
const parseDate = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
};
const addDays = (iso, n) => {
  const d = parseDate(iso);
  if (!d || !Number.isFinite(n)) return "";
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
};
const daysBetween = (a, b) => {
  const da = parseDate(a);
  const db_ = parseDate(b);
  return da && db_ ? Math.round((db_ - da) / 86400000) : "";
};
const fmtDate = (iso) => {
  const d = parseDate(iso);
  return d ? d.toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "—";
};
const delaiOf = (p) =>
  p && p.delaiJours !== undefined && p.delaiJours !== null && p.delaiJours !== ""
    ? Number(p.delaiJours)
    : daysBetween(p && p.dateDebut, p && p.dateFin);

const styles = {
  page: { maxWidth: 820, margin: "0 auto", padding: 20 },
  bar: { display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 20 },
  select: { flex: 1, minWidth: 240, padding: "10px 12px", fontSize: 15 },
  btn: { padding: "10px 16px", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 14, color: "#fff" },
  card: { border: "1px solid #ddd", borderRadius: 8, padding: 20, background: "#fff" },
  row: { display: "flex", flexDirection: "column", marginBottom: 14 },
  label: { fontSize: 12, color: "#666", marginBottom: 4 },
  input: { padding: 8, fontSize: 15, border: "1px solid #ccc", borderRadius: 4 },
  error: { color: "#b00020", marginBottom: 12 },
};

export default function GestionProjets() {
  const navigate = useNavigate();
  const [projets, setProjets] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const snap = await getDocs(collection(db, "projets"));
        const list = snap.docs
          .map((d) => ({ docId: d.id, ...d.data() }))
          .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
        setProjets(list);
      } catch (e) {
        console.error(e);
        setError("Impossible de charger les projets (droits ou connexion).");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const selected = projets.find((p) => p.docId === selectedId) || null;

  const handleSelect = (e) => {
    setSelectedId(e.target.value);
    setEditMode(false);
    setError("");
  };

  const startEdit = () => {
    const initial = {};
    FIELDS.forEach((f) => (initial[f.key] = selected?.[f.key] ?? ""));
    initial.delaiJours = delaiOf(selected) === "" ? "" : String(delaiOf(selected));
    setForm(initial);
    setEditMode(true);
  };

  const handleSave = async () => {
    if (!String(form.name || "").trim()) {
      setError("Le nom du projet est obligatoire.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const delaiTxt = String(form.delaiJours ?? "").trim();
      const delai = delaiTxt === "" ? null : Number(delaiTxt);
      if (delai !== null && (!Number.isInteger(delai) || delai < 0)) {
        setError("Le délai d'exécution doit être un nombre entier de jours (0 ou plus).");
        setSaving(false);
        return;
      }
      const dateFin = delai !== null && form.dateDebut ? addDays(form.dateDebut, delai) : (selected.dateFin ?? "");
      const changes = { ...form, name: form.name.trim(), delaiJours: delai, dateFin, updatedAt: new Date() };
      await updateDoc(doc(db, "projets", selected.docId), changes);
      setProjets((prev) =>
        prev.map((p) => (p.docId === selected.docId ? { ...p, ...changes } : p))
      );
      setEditMode(false);
    } catch (e) {
      console.error(e);
      setError("Échec de l'enregistrement (droits insuffisants ou connexion).");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    const ok = window.confirm(
      `Supprimer définitivement le projet « ${selected.name || selected.docId} » et ses articles ?\n\nLes décomptes, journaux et délais liés ne sont PAS supprimés.\nCette action est irréversible.`
    );
    if (!ok) return;
    setSaving(true);
    setError("");
    try {
      const ids = [selected.docId];
      if (selected.id && selected.id !== selected.docId) ids.push(String(selected.id));
      const refs = [];
      for (const pid of ids) {
        const snap = await getDocs(
          query(collection(db, "articlesProjet"), where("projectId", "==", pid))
        );
        snap.docs.forEach((d) => refs.push(d.ref));
      }
      if (refs.length > 498) {
        setError("Trop d'articles (" + refs.length + ") pour une suppression en un lot. Contactez l'administrateur.");
        return;
      }
      const batch = writeBatch(db);
      refs.forEach((r) => batch.delete(r));
      batch.delete(doc(db, "projets", selected.docId));
      await batch.commit();
      setProjets((prev) => prev.filter((p) => p.docId !== selected.docId));
      setSelectedId("");
      setEditMode(false);
    } catch (e) {
      console.error(e);
      setError("Échec de la suppression (droits insuffisants ou connexion). Rien n'a été supprimé.");
    } finally {
      setSaving(false);
    }
  };

  // jsPDF (polices standard) : on retire ce qui n'est pas en Latin-1 et les espaces fines
  const pdfText = (v) =>
    String(v === undefined || v === null ? "" : v)
      .replace(/[\u202f\u00a0]/g, " ")
      .replace(/[^\u0020-\u00ff]/g, "?");
  const pdfNum = (n) =>
    pdfText((Number.isFinite(n) ? n : 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  const handlePdf = async () => {
    if (!selected) return;
    setError("");
    try {
      const ids = [selected.docId];
      if (selected.id && String(selected.id) !== selected.docId) ids.push(String(selected.id));
      const found = new Map();
      for (const pid of ids) {
        const snap = await getDocs(query(collection(db, "articlesProjet"), where("projectId", "==", pid)));
        snap.docs.forEach((d) => found.set(d.id, d.data()));
      }
      const num = (v) => {
        const n = Number(String(v ?? "").replace(",", "."));
        return Number.isFinite(n) ? n : 0;
      };
      const lignes = Array.from(found.values())
        .map((x) => ({
          designation: String(x.designation ?? ""),
          unite: String(x.unite ?? ""),
          quantite: num(x.quantite),
          prix: num(x.prix),
        }))
        .sort((a, b) => a.designation.localeCompare(b.designation));
      const ht = lignes.reduce((t, l) => t + l.quantite * l.prix, 0);
      const tva = ht * 0.19;

      const pdf = new jsPDF();
      pdf.setFontSize(16);
      pdf.text(pdfText("Fiche projet : " + (selected.name || selected.docId)), 14, 18);
      autoTable(pdf, {
        startY: 26,
        head: [["Rubrique", "Valeur"]],
        body: FIELDS.flatMap((f) => {
          const ligne = [pdfText(f.label), pdfText(selected[f.key] || (f.key === "delaiJours" ? delaiOf(selected) : "") || "-")];
          if (f.key !== "delaiJours") return [ligne];
          const fin = selected.dateDebut && delaiOf(selected) !== "" ? addDays(selected.dateDebut, delaiOf(selected)) : selected.dateFin;
          return [[pdfText("Date de fin (debut + delai)"), pdfText(fmtDate(fin))], ligne];
        }),
        styles: { fontSize: 10 },
        headStyles: { fillColor: [21, 101, 192] },
        columnStyles: { 0: { cellWidth: 55, fontStyle: "bold" } },
      });
      autoTable(pdf, {
        startY: pdf.lastAutoTable.finalY + 10,
        head: [["Designation", "Unite", "Quantite", "Prix unitaire", "Montant"]],
        body: lignes.map((l) => [
          pdfText(l.designation), pdfText(l.unite), pdfNum(l.quantite), pdfNum(l.prix), pdfNum(l.quantite * l.prix),
        ]),
        foot: [
          ["", "", "", "Total HT", pdfNum(ht)],
          ["", "", "", "TVA (19 %)", pdfNum(tva)],
          ["", "", "", "Total TTC", pdfNum(ht + tva)],
        ],
        styles: { fontSize: 9 },
        headStyles: { fillColor: [21, 101, 192] },
        footStyles: { fillColor: [235, 235, 235], textColor: 20 },
        columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
      });
      const nomFichier = String(selected.name || "projet").replace(/[^\w\-]+/g, "_");
      pdf.save("projet_" + nomFichier + ".pdf");
    } catch (e) {
      console.error(e);
      setError("Génération du PDF impossible : " + (e.code || e.message));
    }
  };

  return (
    <div>
      <BackToHome />
      <div style={styles.page}>
        <h2>Gestion des projets</h2>

        <div style={styles.bar}>
          <select
            style={styles.select}
            value={selectedId}
            onChange={handleSelect}
            disabled={loading || saving}
          >
            <option value="">
              {loading ? "Chargement…" : `— Choisir un projet (${projets.length}) —`}
            </option>
            {projets.map((p) => (
              <option key={p.docId} value={p.docId}>
                {p.name || "(sans nom)"}
              </option>
            ))}
          </select>

          <button
            style={{ ...styles.btn, background: "#2e7d32" }}
            onClick={() => navigate("/Project3")}
          >
            + Nouveau projet
          </button>
        </div>

        {error && <div style={styles.error}>{error}</div>}

        {!selected && !loading && (
          <p style={{ color: "#666" }}>
            Sélectionnez un projet pour le consulter ou le modifier, ou créez-en un nouveau.
          </p>
        )}

        {selected && (
          <div style={styles.card}>
            {FIELDS.map((f) => (
              <React.Fragment key={f.key}>
              {f.key === "delaiJours" && (
                <div style={styles.row}>
                  <span style={styles.label}>Date de fin (calculée : début + délai)</span>
                  <strong>
                    {editMode
                      ? (form.dateDebut && String(form.delaiJours ?? "").trim() !== "" && Number.isInteger(Number(form.delaiJours))
                          ? fmtDate(addDays(form.dateDebut, Number(form.delaiJours))) : "—")
                      : fmtDate(selected.dateDebut && delaiOf(selected) !== "" ? addDays(selected.dateDebut, delaiOf(selected)) : selected.dateFin)}
                  </strong>
                </div>
              )}
              <div style={styles.row}>
                <span style={styles.label}>{f.label}</span>
                {editMode ? (
                  f.type === "textarea" ? (
                    <textarea
                      rows={3}
                      style={styles.input}
                      value={form[f.key] ?? ""}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    />
                  ) : (
                    <input
                      type={f.type}
                      style={styles.input}
                      value={form[f.key] ?? ""}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    />
                  )
                ) : (
                  <strong style={{ whiteSpace: "pre-wrap" }}>{selected[f.key] || "—"}</strong>
                )}
              </div>
              </React.Fragment>
            ))}

            <div style={{ marginTop: 6 }}>
              <button style={{ ...styles.btn, background: "#6a1b9a" }} onClick={handlePdf}>
                Télécharger en PDF
              </button>
            </div>

            <BordereauEditor key={selected.docId + String(editMode)} project={selected} editable={editMode} />

            <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
              {editMode ? (
                <>
                  <button
                    style={{ ...styles.btn, background: "#1565c0" }}
                    onClick={handleSave}
                    disabled={saving}
                  >
                    {saving ? "Enregistrement…" : "Enregistrer"}
                  </button>
                  <button
                    style={{ ...styles.btn, background: "#757575" }}
                    onClick={() => setEditMode(false)}
                    disabled={saving}
                  >
                    Annuler
                  </button>
                </>
              ) : (
                <>
                  <button style={{ ...styles.btn, background: "#ef6c00" }} onClick={startEdit} disabled={saving}>
                    Modifier
                  </button>
                  <button style={{ ...styles.btn, background: "#c62828" }} onClick={handleDelete} disabled={saving}>
                    {saving ? "Suppression…" : "Supprimer"}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
