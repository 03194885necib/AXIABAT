import React, { useCallback, useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, query, setDoc, where, serverTimestamp } from "firebase/firestore";
import { db } from "../../firebase";
import BackToHome from "../shared/BackToHome";
import {
  CATEGORIES, STATUTS, calculerDelais, normaliserArret, validerArret, joursArret, estRetenu,
  imputableParDefaut, fmtDateFr, parseIso,
} from "./delaisCalcul";
import { exportDelaisPdf } from "./delaisPdf";

const TVA = 0.19;
const aujourdhuiIso = () => new Date().toISOString().slice(0, 10);
const str = (v) => (v === undefined || v === null ? "" : String(v));
// "" -> 0 ; "12,5" -> 12.5 ; invalide ou négatif -> null
const nonNeg = (v) => {
  const t = str(v).replace(/\s/g, "").replace(",", ".");
  if (t === "") return 0;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const fmt = (n) => (Number.isFinite(n) ? n : 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const delaiProjet = (p) => {
  const d = Number(p.delaiJours);
  if (p.delaiJours !== undefined && p.delaiJours !== null && p.delaiJours !== "" && Number.isInteger(d) && d >= 0) return d;
  const a = parseIso(p.dateDebut);
  const b = parseIso(p.dateFin);
  return a !== null && b !== null && b >= a ? b - a : "";
};

const s = {
  box: { border: "1px solid #ddd", borderRadius: 8, padding: 16, marginBottom: 16, background: "#fff" },
  h: { margin: "0 0 10px", fontSize: 16 },
  row: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 8 },
  lab: { display: "flex", flexDirection: "column", fontSize: 12, color: "#555", gap: 3 },
  inp: { padding: 6, fontSize: 14, border: "1px solid #ccc", borderRadius: 4 },
  btn: { padding: "8px 14px", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13, color: "#fff" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { textAlign: "left", padding: "6px 4px", borderBottom: "1px solid #ccc", fontSize: 12, color: "#555" },
  td: { padding: "4px", borderBottom: "1px solid #eee", verticalAlign: "middle" },
  err: { color: "#b00020", margin: "8px 0", whiteSpace: "pre-wrap" },
  ok: { color: "#2e7d32", margin: "8px 0" },
  kv: { display: "grid", gridTemplateColumns: "260px 1fr", gap: "4px 12px", fontSize: 14 },
};

export function SuiviDelaisProjet({ project }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [arrets, setArrets] = useState([]);
  const [historique, setHistorique] = useState([]);
  const [achevement, setAchevement] = useState("");
  const [receptionProvisoire, setReceptionProvisoire] = useState("");
  const [montantTTC, setMontantTTC] = useState("");
  const [diviseur, setDiviseur] = useState("2000");
  const [plafond, setPlafond] = useState("5");
  const [frais, setFrais] = useState("");
  const [referenceFrais, setReferenceFrais] = useState("CCAP art. 48-2");
  const [noteFrais, setNoteFrais] = useState("");
  const vide = { categorie: "suspension", os: "", dateDebut: "", dateFin: "", motif: "", imputableEntreprise: false, statut: "accepte" };
  const [na, setNa] = useState(vide);
  const [editingIndex, setEditingIndex] = useState(null);
  const [nh, setNh] = useState({ version: "", date: "", observation: "" });

  const ttcBordereau = useCallback(async () => {
    const snap = await getDocs(query(collection(db, "articlesProjet"), where("projectId", "==", project.docId)));
    const ht = snap.docs.reduce((t, d) => {
      const x = d.data();
      return t + (nonNeg(x.quantite) ?? 0) * (nonNeg(x.prix) ?? 0);
    }, 0);
    return Math.round(ht * (1 + TVA) * 100) / 100;
  }, [project.docId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const snap = await getDoc(doc(db, "deadlines", project.docId));
      const d = snap.exists() ? snap.data().suiviCcap || {} : {};
      setArrets(Array.isArray(d.arrets) ? d.arrets.map(normaliserArret) : []);
      setHistorique(Array.isArray(d.historique) ? d.historique : []);
      setAchevement(str(d.dateAchevementReelle));
setReceptionProvisoire(str(d.dateReceptionProvisoire));
      setDiviseur(d.diviseurPenalite ? str(d.diviseurPenalite) : "2000");
      setPlafond(d.plafondPourcent !== undefined ? str(d.plafondPourcent) : "5");
      setFrais(d.fraisEntrepreneur ? str(d.fraisEntrepreneur) : "");
      setReferenceFrais(d.referenceFrais !== undefined ? str(d.referenceFrais) : "CCAP art. 48-2");
      setNoteFrais(str(d.noteFrais));
      if (d.montantTTC !== undefined) setMontantTTC(str(d.montantTTC));
      else setMontantTTC(String(await ttcBordereau()));
    } catch (e) {
      console.error(e);
      setError("Chargement impossible : " + (e?.code || e?.message || String(e)));
    } finally {
      setLoading(false);
    }
  }, [project.docId, ttcBordereau]);

  useEffect(() => { load(); }, [load]);

  const reprendreBordereau = async () => {
    setError("");
    try { setMontantTTC(String(await ttcBordereau())); }
    catch (e) { setError("Bordereau inaccessible : " + (e?.code || e?.message || String(e))); }
  };

  const calcul = useMemo(
    () => calculerDelais({
      dateDebut: project.dateDebut, delaiJours: delaiProjet(project), arrets,
      dateAchevementReelle: achevement, aujourdhui: aujourdhuiIso(),
      montantTTC, diviseurPenalite: diviseur, plafondPourcent: plafond, fraisEntrepreneur: frais,
    }),
    [project, arrets, achevement, montantTTC, diviseur, plafond, frais]
  );

  const changerCategorie = (c) => setNa((p) => ({ ...p, categorie: c, imputableEntreprise: imputableParDefaut(c) }));

  
  const modifierArret = (i) => {
    setNa(normaliserArret(arrets[i]));
    setEditingIndex(i);
    setError("");
    setInfo("");
  };

  const annulerModification = () => {
    setNa(vide);
    setEditingIndex(null);
    setError("");
    setInfo("");
  };
const majArret = (i, champ, v) => {
  setArrets((prev) =>
    prev.map((a, k) =>
      k === i ? { ...a, [champ]: v } : a
    )
  );
};
  const retirerArret = (i) => {
    if (!window.confirm("Confirmer la suppression de cet arrêt de chantier ?")) {
      return;
    }

    setArrets((prev) => prev.filter((_, k) => k !== i));

    if (editingIndex === i) {
      annulerModification();
    } else if (editingIndex !== null && editingIndex > i) {
      setEditingIndex((prev) => prev - 1);
    }

    setInfo("Arrêt supprimé de la liste. Cliquez sur Enregistrer le suivi pour confirmer.");
  };

  const enregistrerArret = () => {
    const a = normaliserArret(na);
    const msg = validerArret(a, aujourdhuiIso());

    if (msg) {
      setError(msg);
      return;
    }

    setError("");

    if (editingIndex !== null) {
      setArrets((prev) =>
        prev.map((item, i) => (i === editingIndex ? a : item))
      );
      setInfo("Arrêt modifié. Cliquez sur Enregistrer le suivi pour confirmer.");
    } else {
      setArrets((prev) => [...prev, a]);
      setInfo("Arrêt ajouté. Cliquez sur Enregistrer le suivi pour confirmer.");
    }

    setNa(vide);
    setEditingIndex(null);
  };

  const ajouterHistorique = () => {
    if (!parseIso(nh.date) || !nh.observation.trim()) { setError("Historique : date et observation requises."); return; }
    setError("");
    setHistorique((prev) => [...prev, { version: nh.version.trim(), date: nh.date, observation: nh.observation.trim() }]);
    setNh({ version: "", date: "", observation: "" });
  };

  const handleSave = async () => {
    setError(""); setInfo("");
    for (const a of arrets) {
      const m = validerArret(a, aujourdhuiIso());
      if (m) { setError("Arrêt « " + (a.motif || a.dateDebut) + " » : " + m); return; }
    }
    const ttc = nonNeg(montantTTC), div = nonNeg(diviseur), pl = nonNeg(plafond), fr = nonNeg(frais);
    if (ttc === null || div === null || pl === null || fr === null) { setError("Montant, taux, plafond ou frais : valeur numérique invalide."); return; }
    if (achevement && !parseIso(achevement)) {
  setError("Date d'achèvement invalide.");
  return;
}

if (receptionProvisoire && !parseIso(receptionProvisoire)) {
  setError("Date de réception provisoire invalide.");
  return;
}

if (
  achevement &&
  receptionProvisoire &&
  receptionProvisoire < achevement
) {
  setError("La réception provisoire ne peut pas précéder l'achèvement réel.");
  return;
}
    setSaving(true);
    try {
      const payload = {
        arrets: arrets.map((x) => { const a = normaliserArret(x); return { categorie: a.categorie, os: a.os, dateDebut: a.dateDebut, dateFin: a.dateFin, motif: a.motif, imputableEntreprise: a.imputableEntreprise, statut: a.statut }; }),
        historique: historique.map((h) => ({ version: str(h.version), date: str(h.date), observation: str(h.observation) })),
        dateAchevementReelle: achevement || "",
dateReceptionProvisoire: receptionProvisoire || "",
montantTTC: ttc, diviseurPenalite: div || 2000, plafondPourcent: pl, fraisEntrepreneur: fr,
        referenceFrais: referenceFrais.trim(), noteFrais: noteFrais.trim(),
      };
      await setDoc(doc(db, "deadlines", project.docId), { suiviCcap: payload, suiviCcapMajLe: serverTimestamp() }, { merge: true });
      setInfo("Suivi des délais enregistré.");
    } catch (e) {
      console.error(e);
      setError("Échec de l'enregistrement : " + (e?.code || e?.message || String(e)));
    } finally {
      setSaving(false);
    }
  };

  const pdf = () => {
    try {
      exportDelaisPdf({
        projet: project, dateDebut: project.dateDebut, delaiJours: delaiProjet(project), calcul, arrets, historique,
       dateAchevementReelle: achevement,
dateReceptionProvisoire: receptionProvisoire,
aujourdhui: aujourdhuiIso(),
referenceFrais,
noteFrais,
      });
    } catch (e) { console.error(e); setError("PDF impossible : " + (e?.message || String(e))); }
  };

  if (loading) return <p>Chargement du suivi des délais…</p>;
  const hoy = aujourdhuiIso();

  return (
    <div>
      {error && <div style={s.err}>{error}</div>}
      {info && <div style={s.ok}>{info}</div>}

      <div style={s.box}>
        <h3 style={s.h}>Synthèse des délais</h3>
        <div style={s.kv}>
          <span>Date de commencement</span><strong>{fmtDateFr(project.dateDebut)}</strong>
          <span>Délai contractuel initial (jours)</span><strong>{delaiProjet(project) === "" ? "—" : delaiProjet(project)}</strong>
          <span>Date de fin initiale</span><strong>{fmtDateFr(calcul.finInitiale)}</strong>
          <span>Jours d'arrêt retenus</span>
          <strong>{calcul.joursRetenus} (suspension {calcul.parCategorie.suspension}, intempéries {calcul.parCategorie.intemperies}, autres {calcul.parCategorie.autre})</strong>
          <span>Date de fin actualisée</span><strong>{fmtDateFr(calcul.finActualisee)}</strong>
          <span>Jours écoulés (hors arrêts)</span><strong>{calcul.joursEcoules} ({Math.round(calcul.avancementDelai * 1000) / 10} % du délai)</strong>
          <span>Jours de retard / d'avance</span><strong>{calcul.joursRetard} / {calcul.joursAvance}</strong>
        </div>
        <p style={{ fontSize: 12, color: "#666" }}>
          Début et délai viennent du module « Gestion des projets » (à modifier là-bas). Jours retenus : arrêts acceptés et non imputables à l'entreprise.
        </p>
        {calcul.arretsInvalides > 0 && <div style={s.err}>{calcul.arretsInvalides} arrêt(s) invalide(s) ignoré(s) dans le calcul.</div>}
      </div>

      <div style={s.box}>
        <h3 style={s.h}>Arrêts de chantier</h3>
        <div style={{ overflowX: "auto" }}>
          <table style={s.table}>
            <thead><tr>
              <th style={s.th}>Catégorie</th><th style={s.th}>O.S</th><th style={s.th}>Du</th><th style={s.th}>Au / reprise</th>
              <th style={s.th}>Jours</th><th style={s.th}>Imputable entreprise</th><th style={s.th}>Statut</th><th style={s.th}>Retenu</th><th style={s.th}>Motif</th><th style={s.th}></th>
            </tr></thead>
            <tbody>
              {arrets.map((a, i) => (
                <tr key={i}>
                  <td style={s.td}>{CATEGORIES[a.categorie]}</td>
                  <td style={s.td}>{a.os || "—"}</td>
                  <td style={s.td}>{fmtDateFr(a.dateDebut)}</td>
                  <td style={s.td}>{a.dateFin ? fmtDateFr(a.dateFin) : "en cours"}</td>
                  <td style={s.td}>{joursArret(a, hoy)}</td>
                  <td style={s.td}><input type="checkbox" checked={a.imputableEntreprise} onChange={(e) => majArret(i, "imputableEntreprise", e.target.checked)} /></td>
                  <td style={s.td}>
                    <select style={s.inp} value={a.statut} onChange={(e) => majArret(i, "statut", e.target.value)}>
                      {Object.keys(STATUTS).map((k) => <option key={k} value={k}>{STATUTS[k]}</option>)}
                    </select>
                  </td>
                  <td style={s.td}>{estRetenu(a) ? "Oui" : "Non"}</td>
                  <td style={s.td}>{a.motif}</td>
                  <td style={s.td}>
  <div style={{ display: "flex", gap: 5 }}>
    <button
      style={{ ...s.btn, background: "#1565c0" }}
      onClick={() => modifierArret(i)}
    >
      Modifier
    </button>

    <button
      style={{ ...s.btn, background: "#c62828" }}
      onClick={() => retirerArret(i)}
    >
      Supprimer
    </button>
  </div>
</td>
                </tr>
              ))}
              {arrets.length === 0 && <tr><td style={s.td} colSpan={10}>Aucun arrêt enregistré.</td></tr>}
            </tbody>
          </table>
        </div>
        <div style={{ ...s.row, marginTop: 12 }}>
          <label style={s.lab}>Catégorie
            <select style={s.inp} value={na.categorie} onChange={(e) => changerCategorie(e.target.value)}>
              {Object.keys(CATEGORIES).map((k) => <option key={k} value={k}>{CATEGORIES[k]}</option>)}
            </select>
          </label>
          <label style={s.lab}>O.S<input style={{ ...s.inp, width: 90 }} value={na.os} onChange={(e) => setNa({ ...na, os: e.target.value })} /></label>
          <label style={s.lab}>Date d'arrêt / début<input type="date" style={s.inp} value={na.dateDebut} onChange={(e) => setNa({ ...na, dateDebut: e.target.value })} /></label>
          <label style={s.lab}>{na.categorie === "suspension" ? "Date de reprise (vide = en cours)" : "Date de fin"}
            <input type="date" style={s.inp} value={na.dateFin} onChange={(e) => setNa({ ...na, dateFin: e.target.value })} />
          </label>
          <label style={s.lab}>Motif<input style={{ ...s.inp, width: 200 }} value={na.motif} onChange={(e) => setNa({ ...na, motif: e.target.value })} /></label>
          <label style={s.lab}>Imputable entreprise
            <input type="checkbox" checked={na.imputableEntreprise} onChange={(e) => setNa({ ...na, imputableEntreprise: e.target.checked })} />
          </label>
          <label style={s.lab}>Statut
            <select style={s.inp} value={na.statut} onChange={(e) => setNa({ ...na, statut: e.target.value })}>
              {Object.keys(STATUTS).map((k) => <option key={k} value={k}>{STATUTS[k]}</option>)}
            </select>
          </label>
          <button
  style={{
    ...s.btn,
    background: editingIndex !== null ? "#1565c0" : "#2e7d32"
  }}
  onClick={enregistrerArret}
>
  {editingIndex !== null
    ? "Enregistrer les modifications"
    : "+ Ajouter l'arrêt"}
</button>

{editingIndex !== null && (
  <button
    style={{ ...s.btn, background: "#757575" }}
    onClick={annulerModification}
  >
    Annuler
  </button>
)}
        </div>
      </div>

      <div style={s.box}>
        <h3 style={s.h}>Pénalités de retard et incidences financières (CCAP art. 48)</h3>
        <div style={s.row}>
          <label style={s.lab}>
  Date d'achèvement réel des travaux
  <input
    type="date"
    style={s.inp}
    value={achevement}
    onChange={(e) => setAchevement(e.target.value)}
  />
</label>

<label style={s.lab}>
  Date de réception provisoire (PV)
  <input
    type="date"
    style={s.inp}
    value={receptionProvisoire}
    onChange={(e) => setReceptionProvisoire(e.target.value)}
  />
</label>
          <label style={s.lab}>Montant TTC des travaux exécutés
            <input style={{ ...s.inp, width: 160 }} value={montantTTC} onChange={(e) => setMontantTTC(e.target.value)} />
          </label>
          <button style={{ ...s.btn, background: "#455a64" }} onClick={reprendreBordereau}>Reprendre le TTC du bordereau</button>
          <label style={s.lab}>Taux : 1 /<input style={{ ...s.inp, width: 80 }} value={diviseur} onChange={(e) => setDiviseur(e.target.value)} /></label>
          <label style={s.lab}>Plafond (% du TTC, 0 = aucun)<input style={{ ...s.inp, width: 90 }} value={plafond} onChange={(e) => setPlafond(e.target.value)} /></label>
        </div>
        <div style={s.row}>
          <label style={s.lab}>Frais supportés par l'entrepreneur<input style={{ ...s.inp, width: 160 }} value={frais} onChange={(e) => setFrais(e.target.value)} /></label>
          <label style={s.lab}>Référence<input style={{ ...s.inp, width: 160 }} value={referenceFrais} onChange={(e) => setReferenceFrais(e.target.value)} /></label>
          <label style={s.lab}>Note indicative<input style={{ ...s.inp, width: 300 }} value={noteFrais} onChange={(e) => setNoteFrais(e.target.value)} /></label>
        </div>
        <div style={s.kv}>
          <span>Pénalité par jour</span><strong>{fmt(calcul.penaliteJour)}</strong>
          <span>Jours de retard</span><strong>{calcul.joursRetard}{calcul.situationAu === "aujourdhui" ? " (situation à ce jour)" : ""}</strong>
          <span>Pénalité avant plafond</span><strong>{fmt(calcul.penaliteBrute)}</strong>
          <span>Plafond</span><strong>{calcul.plafondMontant === null ? "aucun" : fmt(calcul.plafondMontant)}</strong>
          <span>Pénalité estimée</span><strong>{fmt(calcul.penaliteEstimee)}{calcul.plafondAtteint ? " (plafond atteint)" : ""}</strong>
          <span>Frais de l'entrepreneur</span><strong>{fmt(calcul.fraisEntrepreneur)}</strong>
          <span>Total des incidences financières</span><strong>{fmt(calcul.totalIncidences)}</strong>
        </div>
        <p style={{ fontSize: 12, color: "#666" }}>
          Le TTC du bordereau est le montant du marché, pas le cumul des décomptes : ajustez-le au montant réellement exécuté.
        </p>
      </div>

      <div style={s.box}>
        <h3 style={s.h}>Historique du dossier d'exécution</h3>
        <table style={s.table}>
          <thead><tr><th style={s.th}>N° version</th><th style={s.th}>Date</th><th style={s.th}>Observation</th><th style={s.th}></th></tr></thead>
          <tbody>
            {historique.map((h, i) => (
              <tr key={i}>
                <td style={s.td}>{h.version || "—"}</td><td style={s.td}>{fmtDateFr(h.date)}</td><td style={s.td}>{h.observation}</td>
                <td style={s.td}><button style={{ ...s.btn, background: "#c62828" }} onClick={() => setHistorique((p) => p.filter((_, k) => k !== i))}>Retirer</button></td>
              </tr>
            ))}
            {historique.length === 0 && <tr><td style={s.td} colSpan={4}>Aucune entrée.</td></tr>}
          </tbody>
        </table>
        <div style={{ ...s.row, marginTop: 10 }}>
          <label style={s.lab}>N° version<input style={{ ...s.inp, width: 90 }} value={nh.version} onChange={(e) => setNh({ ...nh, version: e.target.value })} /></label>
          <label style={s.lab}>Date<input type="date" style={s.inp} value={nh.date} onChange={(e) => setNh({ ...nh, date: e.target.value })} /></label>
          <label style={s.lab}>Observation<input style={{ ...s.inp, width: 340 }} value={nh.observation} onChange={(e) => setNh({ ...nh, observation: e.target.value })} /></label>
          <button style={{ ...s.btn, background: "#2e7d32" }} onClick={ajouterHistorique}>+ Ajouter</button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 10 }}>
        <button style={{ ...s.btn, background: "#1565c0" }} onClick={handleSave} disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer le suivi"}</button>
        <button style={{ ...s.btn, background: "#6a1b9a" }} onClick={pdf}>Télécharger en PDF</button>
      </div>
    </div>
  );
}

// Page autonome : choix du projet puis suivi des délais.
export default function SuiviDelais() {
  const [projets, setProjets] = useState([]);
  const [choix, setChoix] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, "projets"));
        const list = snap.docs
          .map((d) => { const x = d.data(); return { ...x, id: d.id, docId: d.id, nomProjet: x.name ?? x.nomProjet ?? "" }; })
          .sort((a, b) => a.nomProjet.localeCompare(b.nomProjet));
        setProjets(list);
      } catch (e) {
        console.error(e);
        setError("Projets inaccessibles : " + (e?.code || e?.message || String(e)));
      }
    })();
  }, []);

  const projet = projets.find((p) => p.docId === choix) || null;
  return (
    <div>
      <BackToHome />
      <div style={{ maxWidth: 1000, margin: "0 auto", padding: 20 }}>
        <h2>Suivi des délais contractuels</h2>
        {error && <div style={s.err}>{error}</div>}
        <select style={{ ...s.inp, minWidth: 320, marginBottom: 16 }} value={choix} onChange={(e) => setChoix(e.target.value)}>
          <option value="">— Choisir un projet ({projets.length}) —</option>
          {projets.map((p) => <option key={p.docId} value={p.docId}>{(p.nomProjet || "(sans nom)") + " — " + p.docId.slice(0, 5)}</option>)}
        </select>
        {projet && <SuiviDelaisProjet key={projet.docId} project={projet} />}
      </div>
    </div>
  );
}
