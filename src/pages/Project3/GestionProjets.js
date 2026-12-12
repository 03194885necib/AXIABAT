import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { collection, getDocs, doc, updateDoc, writeBatch, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import BackToHome from "../../Components/shared/BackToHome";
import BordereauEditor from "./BordereauEditor";

const FIELDS = [
  { key: "name", label: "Nom du projet", type: "text" },
  { key: "description", label: "Description", type: "textarea" },
  { key: "banque", label: "Banque", type: "text" },
  { key: "dateDebut", label: "Date de début", type: "date" },
  { key: "dateFin", label: "Date de fin", type: "date" },
];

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
      const changes = { ...form, name: form.name.trim(), updatedAt: new Date() };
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
              <div key={f.key} style={styles.row}>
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
            ))}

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
