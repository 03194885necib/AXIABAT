import React, { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs, doc, writeBatch, query, where } from "firebase/firestore";
import { db } from "../../firebase";

const TVA_RATE = 0.19;

const str = (v) => (v === undefined || v === null ? "" : String(v));
// "" -> 0 ; "12,5" -> 12.5 ; invalide ou négatif -> null
const parseNum = (v) => {
  const t = str(v).replace(/\s/g, "").replace(",", ".");
  if (t === "") return 0;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const num0 = (v) => parseNum(v) ?? 0;
const norm = (t) => str(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const fmt = (n) =>
  (Number.isFinite(n) ? n : 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const s = {
  wrap: { marginTop: 24, borderTop: "1px solid #ddd", paddingTop: 16 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 14 },
  th: { textAlign: "left", fontSize: 12, color: "#555", padding: "6px 4px", borderBottom: "1px solid #ccc" },
  td: { padding: "4px", borderBottom: "1px solid #eee", verticalAlign: "middle" },
  input: { width: "100%", padding: 5, fontSize: 14, border: "1px solid #ccc", borderRadius: 4, boxSizing: "border-box" },
  btn: { padding: "8px 14px", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13, color: "#fff" },
  err: { color: "#b00020", margin: "10px 0", whiteSpace: "pre-wrap" },
  ok: { color: "#2e7d32", margin: "10px 0" },
};

export default function BordereauEditor({ project, editable }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [catalog, setCatalog] = useState(null);
  const [catalogId, setCatalogId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const ids = [project.docId];
      if (project.id && String(project.id) !== project.docId) ids.push(String(project.id));
      const found = new Map();
      for (const pid of ids) {
        const snap = await getDocs(
          query(collection(db, "articlesProjet"), where("projectId", "==", pid))
        );
        snap.docs.forEach((d) => found.set(d.id, d.data()));
      }
      const list = Array.from(found.entries()).map(([id, x]) => ({
        key: id,
        docId: id,
        articleId: str(x.articleId),
        designation: str(x.designation),
        unite: str(x.unite),
        quantite: str(x.quantite),
        prix: str(x.prix),
        deleted: false,
      }));
      list.sort((a, b) => a.designation.localeCompare(b.designation));
      setRows(list);
    } catch (e) {
      console.error(e);
      setError("Chargement du bordereau impossible : " + (e.code || e.message));
    } finally {
      setLoading(false);
    }
  }, [project.docId, project.id]);

  useEffect(() => {
    load();
  }, [load]);

  const setField = (key, field, value) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));

  const addManual = () =>
    setRows((prev) => [
      ...prev,
      { key: "new-" + Date.now() + "-" + prev.length, docId: null, articleId: "", designation: "", unite: "", quantite: "", prix: "", deleted: false, valeurAjoutee: null, metal: null },
    ]);

  const loadCatalog = async () => {
    setError("");
    try {
      const snap = await getDocs(collection(db, "articles"));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => str(a.numero).localeCompare(str(b.numero)));
      setCatalog(list);
    } catch (e) {
      console.error(e);
      setError("Catalogue inaccessible : " + (e.code || e.message));
    }
  };

  const addFromCatalog = () => {
    const a = (catalog || []).find((x) => x.id === catalogId);
    if (!a) return;
    const dejaPresent = rows.some((r) => !r.deleted && ((r.articleId && r.articleId === a.id) || norm(r.designation) === norm(a.designation)));
    if (dejaPresent) {
      setError("Cet article est déjà dans le bordereau : " + str(a.designation));
      return;
    }
    setError("");
    setRows((prev) => [
      ...prev,
      {
        key: "new-" + Date.now() + "-" + prev.length,
        docId: null,
        articleId: a.id,
        designation: str(a.designation),
        unite: str(a.unite),
        quantite: "",
        prix: str(a.prix),
        deleted: false,
        valeurAjoutee: a.valeurAjoutee ?? null,
        metal: a.metal ?? null,
      },
    ]);
    setCatalogId("");
  };

  const toggleDelete = (key) =>
    setRows((prev) =>
      prev.flatMap((r) => {
        if (r.key !== key) return [r];
        if (!r.docId) return [];
        return [{ ...r, deleted: !r.deleted }];
      })
    );

  const activeRows = useMemo(() => rows.filter((r) => !r.deleted), [rows]);

  const totals = useMemo(() => {
    let ht = 0;
    activeRows.forEach((r) => {
      const q = num0(r.quantite);
      ht += q * num0(r.prix);
    });
    const tva = ht * TVA_RATE;
    return { ht, tva, ttc: ht + tva };
  }, [activeRows]);

  const handleSave = async () => {
    setError("");
    setInfo("");
    const payloads = [];
    for (const r of rows) {
      if (r.deleted) continue;
      const designation = r.designation.trim();
      if (!designation) {
        setError("Chaque ligne doit avoir une désignation.");
        return;
      }
      const quantite = parseNum(r.quantite);
      const prix = parseNum(r.prix);
      if (quantite === null || prix === null) {
        setError("Valeur numérique invalide (ou négative) pour : " + designation);
        return;
      }
      payloads.push({ r, data: { designation, unite: r.unite.trim(), quantite, prix } });
    }
    const vus = new Set();
    for (const { r } of payloads) {
      const cle = norm(r.designation);
      if (vus.has(cle)) {
        setError("Article en double dans le bordereau : " + r.designation.trim());
        return;
      }
      vus.add(cle);
    }
    const deletions = rows.filter((r) => r.deleted && r.docId);
    if (payloads.length + deletions.length > 499) {
      setError("Trop de lignes pour un seul lot (max 499).");
      return;
    }
    setSaving(true);
    try {
      const batch = writeBatch(db);
      const now = new Date();
      payloads.forEach(({ r, data }) => {
        if (r.docId) {
          batch.update(doc(db, "articlesProjet", r.docId), { ...data, updatedAt: now });
        } else {
          batch.set(doc(collection(db, "articlesProjet")), {
            ...data,
            projectId: project.docId,
            articleId: r.articleId || null,
            valeurAjoutee: r.valeurAjoutee ?? null,
            metal: r.metal ?? null,
            createdAt: now,
          });
        }
      });
      deletions.forEach((r) => batch.delete(doc(db, "articlesProjet", r.docId)));
      await batch.commit();
      setInfo("Bordereau enregistré.");
      await load();
    } catch (e) {
      console.error(e);
      setError("Échec de l'enregistrement du bordereau : " + (e.code || e.message) + "\nRien n'a été modifié.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={s.wrap}>
      <h3 style={{ marginTop: 0 }}>Bordereau de prix ({activeRows.length} articles)</h3>
      {loading && <p>Chargement du bordereau…</p>}
      {error && <div style={s.err}>{error}</div>}
      {info && <div style={s.ok}>{info}</div>}

      {!loading && (
        <div style={{ overflowX: "auto" }}>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Désignation</th>
                <th style={s.th}>Unité</th>
                <th style={s.th}>Quantité</th>
                <th style={s.th}>Prix unitaire</th>
                <th style={s.th}>Montant</th>
                {editable && <th style={s.th}></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const montant = num0(r.quantite) * num0(r.prix);
                const cell = (field, w) =>
                  editable && !r.deleted ? (
                    <input style={{ ...s.input, width: w }} value={r[field]} onChange={(e) => setField(r.key, field, e.target.value)} />
                  ) : (
                    <span>{r[field] || "—"}</span>
                  );
                return (
                  <tr key={r.key} style={{ opacity: r.deleted ? 0.4 : 1, textDecoration: r.deleted ? "line-through" : "none" }}>
                    <td style={s.td}>{cell("designation", 260)}</td>
                    <td style={s.td}>{cell("unite", 60)}</td>
                    <td style={s.td}>{cell("quantite", 90)}</td>
                    <td style={s.td}>{cell("prix", 100)}</td>
                    <td style={s.td}>{fmt(montant)}</td>
                    {editable && (
                      <td style={s.td}>
                        <button style={{ ...s.btn, background: r.deleted ? "#757575" : "#c62828" }} onClick={() => toggleDelete(r.key)} disabled={saving}>
                          {r.deleted ? "Rétablir" : "Retirer"}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td style={s.td} colSpan={6}>Aucun article dans le bordereau de ce projet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p style={{ marginTop: 12 }}>
        <strong>Total HT : {fmt(totals.ht)}</strong>
        <br />
        <span>TVA ({Math.round(TVA_RATE * 100)} %) : {fmt(totals.tva)}</span>
        <br />
        <strong>Total TTC : {fmt(totals.ttc)}</strong>
      </p>

      {editable && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <button style={{ ...s.btn, background: "#2e7d32" }} onClick={addManual} disabled={saving}>+ Ligne manuelle</button>
          {catalog === null ? (
            <button style={{ ...s.btn, background: "#455a64" }} onClick={loadCatalog} disabled={saving}>+ Depuis le catalogue…</button>
          ) : (
            <>
              <select value={catalogId} onChange={(e) => setCatalogId(e.target.value)} style={{ padding: 7, maxWidth: 360 }}>
                <option value="">— Article du catalogue —</option>
                {catalog.map((a) => (
                  <option key={a.id} value={a.id}>{str(a.numero)} — {str(a.designation)}</option>
                ))}
              </select>
              <button style={{ ...s.btn, background: "#455a64" }} onClick={addFromCatalog} disabled={!catalogId || saving}>Ajouter</button>
            </>
          )}
          <button style={{ ...s.btn, background: "#1565c0" }} onClick={handleSave} disabled={saving}>
            {saving ? "Enregistrement…" : "Enregistrer le bordereau"}
          </button>
        </div>
      )}
    </div>
  );
}
