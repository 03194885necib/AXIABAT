import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { db } from "../../firebase";
import {
  collection, addDoc, getDocs, query, orderBy, serverTimestamp, updateDoc, deleteDoc, doc,
} from "firebase/firestore";
import { useAuth } from "../../context/AuthContext";
import ProjectSelector from "../shared/ProjectSelector";
import BackToHome from "../shared/BackToHome";

const C = {
  primary: "#1e3a5f", accent: "#f59e0b", success: "#10b981",
  danger: "#ef4444", text: "#1e293b", muted: "#64748b",
  border: "#e2e8f0", bg: "#f8fafc", white: "#ffffff",
};

const TEMPS_OPTIONS = ["Ensoleillé","Nuageux","Pluvieux","Venteux","Orageux","Brumeux"];

export default function JournalChantier() {
  const navigate = useNavigate();
  const { currentUser, userProfile } = useAuth();

  const [vue, setVue] = useState("selection"); // "selection" | "liste" | "nouveau"
  const [projets, setProjets] = useState([]);
  const [projetSelectionne, setProjetSelectionne] = useState(null);
  const [journaux, setJournaux] = useState([]);
  const [loadingProjets, setLoadingProjets] = useState(true);
  const [loadingJournaux, setLoadingJournaux] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [editingId, setEditingId] = useState(null);

  const [form, setForm] = useState({
    date: new Date().toISOString().split("T")[0],
    temps: "Ensoleillé", horaireDebut: "08:00", horaireFin: "17:00",
    entreprise: "", missionControle: "",
    instructionsOuvrage: "", instructionsControle: "", observations: "",
  });

  const [personnel, setPersonnel] = useState([{ poste: "", nombre: "" }]);
  const [materiel, setMateriel] = useState([{ designation: "", quantite: "", etat: "marche" }]);
  const [approvisionnement, setApprovisionnement] = useState([{ designation: "", quantite: "", unite: "" }]);
  const [travaux, setTravaux] = useState([{ designation: "", localisation: "", observations: "" }]);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Charger projets
  useEffect(() => {
    const fetchProjets = async () => {
      setLoadingProjets(true);
      try {
        const snap = await getDocs(collection(db, "projets"));
        setProjets(snap.docs.map((d) => {
          const x = d.data();
          return { ...x, id: d.id, docId: d.id, nomProjet: x.name ?? x.nomProjet ?? "", numProjet: x.numProjet ?? x.id ?? "" };
        }));
      } catch (err) { console.error(err); }
      finally { setLoadingProjets(false); }
    };
    fetchProjets();
  }, []);

  // Charger journaux du projet sélectionné
  const handleSelectProjet = async (projet) => {
    setProjetSelectionne(projet);
    setLoadingJournaux(true);
    try {
      const snap = await getDocs(
        query(collection(db, "journauxDeChantier"), orderBy("createdAt", "desc"))
      );
      const tous = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setJournaux(tous.filter((j) => j.projetId === projet.id));
    } catch (err) { console.error(err); }
    finally { setLoadingJournaux(false); }
    setVue("liste");
  };

  const handleFormChange = (e) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const updatePersonnel = (i, f, v) => setPersonnel((p) => p.map((x, idx) => idx === i ? { ...x, [f]: v } : x));
  const addPersonnel = () => setPersonnel((p) => [...p, { poste: "", nombre: "" }]);
  const removePersonnel = (i) => setPersonnel((p) => p.filter((_, idx) => idx !== i));

  const updateMateriel = (i, f, v) => setMateriel((p) => p.map((x, idx) => idx === i ? { ...x, [f]: v } : x));
  const addMateriel = () => setMateriel((m) => [...m, { designation: "", quantite: "", etat: "marche" }]);
  const removeMateriel = (i) => setMateriel((m) => m.filter((_, idx) => idx !== i));

  const updateAppro = (i, f, v) => setApprovisionnement((p) => p.map((x, idx) => idx === i ? { ...x, [f]: v } : x));
  const addAppro = () => setApprovisionnement((a) => [...a, { designation: "", quantite: "", unite: "" }]);
  const removeAppro = (i) => setApprovisionnement((a) => a.filter((_, idx) => idx !== i));

  const updateTravaux = (i, f, v) => setTravaux((p) => p.map((x, idx) => idx === i ? { ...x, [f]: v } : x));
  const addTravaux = () => setTravaux((t) => [...t, { designation: "", localisation: "", observations: "" }]);
  const removeTravaux = (i) => setTravaux((t) => t.filter((_, idx) => idx !== i));

  const resetForm = () => {
    setEditingId(null);
    setForm({ date: new Date().toISOString().split("T")[0], temps: "Ensoleillé", horaireDebut: "08:00", horaireFin: "17:00", entreprise: projetSelectionne?.entreprise || "", missionControle: "", instructionsOuvrage: "", instructionsControle: "", observations: "" });
    setPersonnel([{ poste: "", nombre: "" }]);
    setMateriel([{ designation: "", quantite: "", etat: "marche" }]);
    setApprovisionnement([{ designation: "", quantite: "", unite: "" }]);
    setTravaux([{ designation: "", localisation: "", observations: "" }]);
  };

  const FORM_KEYS = ["date", "temps", "horaireDebut", "horaireFin", "entreprise", "missionControle", "instructionsOuvrage", "instructionsControle", "observations"];
  const canEdit = ["admin", "chef_projet", "conducteur"].includes(userProfile?.role);
  const canDelete = ["admin", "chef_projet"].includes(userProfile?.role);

  const startEdit = (j) => {
    const f = {};
    FORM_KEYS.forEach((k) => { f[k] = j[k] ?? (k === "temps" ? "Ensoleillé" : ""); });
    setForm(f);
    setPersonnel(j.personnel && j.personnel.length ? j.personnel : [{ poste: "", nombre: "" }]);
    setMateriel(j.materiel && j.materiel.length ? j.materiel : [{ designation: "", quantite: "", etat: "marche" }]);
    setApprovisionnement(j.approvisionnement && j.approvisionnement.length ? j.approvisionnement : [{ designation: "", quantite: "", unite: "" }]);
    setTravaux(j.travaux && j.travaux.length ? j.travaux : [{ designation: "", localisation: "", observations: "" }]);
    setEditingId(j.id);
    setVue("nouveau");
  };

  const handleDelete = async (j) => {
    if (!window.confirm("Supprimer définitivement le journal du " + (j.date || "?") + " ? Cette action est irréversible.")) return;
    try {
      await deleteDoc(doc(db, "journauxDeChantier", j.id));
      setJournaux((prev) => prev.filter((x) => x.id !== j.id));
      showToast("Journal supprimé.");
    } catch (error) {
      console.error(error);
      showToast("Suppression impossible : " + (error?.code || error?.message || String(error)) + ".", "error");
    }
  };

  const validate = () => {
    if (!form.date) return "La date est requise.";
    if (!form.entreprise.trim()) return "L'entreprise est requise.";
    if (personnel.some((p) => !p.poste.trim())) return "Remplissez tous les postes du personnel.";
    if (travaux.some((t) => !t.designation.trim())) return "Remplissez toutes les désignations des travaux.";
    return null;
  };

  const handleSave = async () => {
    const err = validate();
    if (err) { showToast(err, "error"); return; }
    setSaving(true);
    try {
      if (editingId) {
        await updateDoc(doc(db, "journauxDeChantier", editingId), {
          ...form, personnel, materiel, approvisionnement, travaux,
          updatedBy: currentUser?.uid || "",
          updatedByName: userProfile?.displayName || currentUser?.email || "",
          updatedAt: serverTimestamp(),
        });
        setJournaux((prev) => prev.map((x) => (x.id === editingId ? { ...x, ...form, personnel, materiel, approvisionnement, travaux } : x)));
        showToast("Journal modifié avec succès !");
        resetForm();
        setVue("liste");
        return;
      }
      const docRef = await addDoc(collection(db, "journauxDeChantier"), {
        ...form,
        projetId: projetSelectionne.id,
        nomProjet: projetSelectionne.nomProjet,
        numProjet: projetSelectionne.numProjet || "",
        chantier: projetSelectionne.nomProjet,
        personnel, materiel, approvisionnement, travaux,
        createdBy: currentUser?.uid || "",
        createdByName: userProfile?.displayName || currentUser?.email || "",
        createdAt: serverTimestamp(),
      });
      setJournaux((prev) => [{ id: docRef.id, ...form, personnel, materiel, approvisionnement, travaux, createdByName: userProfile?.displayName || "" }, ...prev]);
      showToast("Journal enregistré avec succès !");
      resetForm();
      setVue("liste");
    } catch (error) {
      console.error(error);
      showToast("Erreur lors de l'enregistrement : " + (error?.code || error?.message || String(error)) + ".", "error");
    } finally { setSaving(false); }
  };

  const handlePrint = () => handlePrintData(form, personnel, materiel, approvisionnement, travaux);
  const printEntry = (j) => {
    const f = {};
    FORM_KEYS.forEach((k) => { f[k] = j[k] ?? ""; });
    handlePrintData(f, j.personnel || [], j.materiel || [], j.approvisionnement || [], j.travaux || []);
  };

  const handlePrintData = (form, personnel, materiel, approvisionnement, travaux) => {
    const win = window.open("", "_blank");
    const totalPersonnel = personnel.reduce((s, p) => s + parseInt(p.nombre || 0), 0);
    win.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>
      <title>Journal de Chantier — ${form.date}</title>
      <style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;font-size:11px;padding:15mm}
      h1{text-align:center;font-size:16px;border-bottom:2px solid #1e3a5f;padding-bottom:8px;margin-bottom:12px;color:#1e3a5f}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
      .box{border:1px solid #ccc;padding:6px 10px;border-radius:4px}
      .lbl{font-size:9px;color:#666;text-transform:uppercase}.val{font-weight:bold;font-size:12px}
      .sec{margin-bottom:12px}.sec-title{background:#1e3a5f;color:white;padding:5px 10px;font-weight:bold;border-radius:3px 3px 0 0}
      table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:5px 8px;text-align:left}
      th{background:#f0f4f8;font-size:10px}
      .visas{display:grid;grid-template-columns:1fr 1fr 1fr;gap:20px;margin-top:20px}
      .visa{border-top:2px solid #1e3a5f;padding-top:8px;text-align:center}.visa-sp{height:50px}
      </style></head><body>
      <h1>📋 JOURNAL DE CHANTIER — ${projetSelectionne?.nomProjet || ""}</h1>
      <div class="grid">
        <div class="box"><div class="lbl">Projet</div><div class="val">${projetSelectionne?.nomProjet || ""}</div></div>
        <div class="box"><div class="lbl">Date</div><div class="val">${new Date(form.date).toLocaleDateString("fr-DZ")}</div></div>
        <div class="box"><div class="lbl">Entreprise</div><div class="val">${form.entreprise}</div></div>
        <div class="box"><div class="lbl">Météo</div><div class="val">${form.temps}</div></div>
        <div class="box"><div class="lbl">Horaires</div><div class="val">${form.horaireDebut} — ${form.horaireFin}</div></div>
        <div class="box"><div class="lbl">Mission de contrôle</div><div class="val">${form.missionControle || "—"}</div></div>
      </div>
      <div class="sec"><div class="sec-title">PERSONNEL (Total : ${totalPersonnel} personnes)</div>
      <table><thead><tr><th>Poste</th><th>Nombre</th></tr></thead><tbody>
      ${personnel.map((p) => `<tr><td>${p.poste}</td><td>${p.nombre}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="sec"><div class="sec-title">MATÉRIEL</div>
      <table><thead><tr><th>Désignation</th><th>Quantité</th><th>État</th></tr></thead><tbody>
      ${materiel.map((m) => `<tr><td>${m.designation}</td><td>${m.quantite}</td><td>${m.etat}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="sec"><div class="sec-title">APPROVISIONNEMENT</div>
      <table><thead><tr><th>Désignation</th><th>Quantité</th><th>Unité</th></tr></thead><tbody>
      ${approvisionnement.map((a) => `<tr><td>${a.designation}</td><td>${a.quantite}</td><td>${a.unite}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="sec"><div class="sec-title">TRAVAUX RÉALISÉS</div>
      <table><thead><tr><th>Désignation</th><th>Localisation</th><th>Observations</th></tr></thead><tbody>
      ${travaux.map((t) => `<tr><td>${t.designation}</td><td>${t.localisation}</td><td>${t.observations}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="visas">
        <div class="visa"><div class="visa-sp"></div><div class="lbl">Chef de Chantier</div></div>
        <div class="visa"><div class="visa-sp"></div><div class="lbl">Mission de Contrôle</div></div>
        <div class="visa"><div class="visa-sp"></div><div class="lbl">Chef de Projet</div></div>
      </div></body></html>`);
    win.document.close();
    win.print();
  };

  if (!projetSelectionne) {
    return (
      <div>
        <BackToHome />
        <ProjectSelector
          moduleTitle="Journal de Chantier"
          moduleIcon="📓"
          moduleDesc="Sélectionnez le projet pour accéder à son journal de chantier"
          onSelect={(projet) => { handleSelectProjet(projet); }}
        />
      </div>
    );
  }

  return (
    <>
      <BackToHome />
      <div style={s.page}>
        {toast && (
          <div style={{ ...s.toast, background: toast.type === "error" ? C.danger : C.success }}>
            {toast.msg}
          </div>
        )}

      {/* En-tête */}
      <div style={s.header}>
        <div>
          <div style={s.breadcrumb}>
            <span style={s.breadcrumbLink} onClick={() => navigate("/FirstPage")}>Accueil</span>
            <span style={s.breadcrumbSep}>/</span>
            {vue !== "selection" && (
              <>
                <span style={s.breadcrumbLink} onClick={() => setVue("selection")}>Projets</span>
                <span style={s.breadcrumbSep}>/</span>
              </>
            )}
            <span>{vue === "selection" ? "Journal de Chantier" : vue === "liste" ? projetSelectionne?.nomProjet : "Nouveau Journal"}</span>
          </div>
          <h1 style={s.title}>📓 Journal de Chantier</h1>
          <p style={s.subtitle}>{userProfile?.displayName || currentUser?.email}</p>
        </div>
        <div style={s.headerActions}>
          {vue === "liste" && (
            <>
              <button style={s.btnSecondary} onClick={() => setVue("selection")}>← Changer de projet</button>
              <button style={s.btnPrimary} onClick={() => setVue("nouveau")}>+ Nouveau Journal</button>
            </>
          )}
          {vue === "nouveau" && (
            <>
              <button style={s.btnSecondary} onClick={() => { setVue("liste"); resetForm(); }}>← Retour</button>
              <button style={s.btnOutline} onClick={handlePrint}>🖨️ Imprimer</button>
              <button style={s.btnPrimary} onClick={handleSave} disabled={saving}>
                {saving ? "Enregistrement..." : "💾 Enregistrer"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* ========== VUE SÉLECTION PROJET ========== */}
      {vue === "selection" && (
        <div style={s.content}>
          <div style={s.selectionCard}>
            {/* Titre */}
            <div style={s.selectionHeader}>
              <span style={s.selectionIcon}>📓</span>
              <h2 style={s.selectionTitle}>Journal de Chantier</h2>
              <p style={s.selectionSubtitle}>
                Sélectionnez le projet pour accéder à son journal de chantier
              </p>
            </div>

            {/* Roulette de sélection */}
            {loadingProjets ? (
              <div style={s.center}>Chargement des projets...</div>
            ) : projets.length === 0 ? (
              <div style={s.emptyState}>
                <span style={s.emptyIcon}>📁</span>
                <p style={s.emptyTitle}>Aucun projet disponible</p>
                <p style={s.emptyText}>Créez d'abord une fiche projet pour accéder au journal.</p>
                <button style={s.btnPrimary} onClick={() => navigate("/FicheProjet")}>
                  Créer un projet
                </button>
              </div>
            ) : (
              <div style={s.rouletteWrapper}>
                <label style={s.rouletteLabel}>Projet *</label>
                <select
                  style={s.roulette}
                  defaultValue=""
                  onChange={(e) => {
                    const p = projets.find((x) => x.id === e.target.value);
                    if (p) handleSelectProjet(p);
                  }}
                >
                  <option value="" disabled>-- Sélectionnez un projet --</option>
                  {projets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.numProjet ? `[${p.numProjet}] ` : ""}{p.nomProjet}
                    </option>
                  ))}
                </select>

                {/* Ou choisir dans les cartes */}
                <div style={s.ouDivider}>
                  <span style={s.ouText}>ou choisissez directement</span>
                </div>

                <div style={s.projetGrid}>
                  {projets.map((p) => (
                    <div
                      key={p.id}
                      style={s.projetCard}
                      onClick={() => handleSelectProjet(p)}
                    >
                      <div style={s.projetCardIcon}>📋</div>
                      <div style={s.projetCardNum}>{p.numProjet || "—"}</div>
                      <div style={s.projetCardNom}>{p.nomProjet}</div>
                      <div style={s.projetCardMeta}>
                        {p.lieu && <span>📍 {p.lieu}</span>}
                        {p.delais && <span>⏱ {p.delais} jours</span>}
                      </div>
                      <div style={s.projetCardBtn}>Ouvrir le journal →</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========== VUE LISTE JOURNAUX ========== */}
      {vue === "liste" && (
        <div style={s.content}>
          {/* Info projet sélectionné */}
          <div style={s.projetBanner}>
            <div style={s.projetBannerLeft}>
              <span style={s.projetBannerIcon}>📋</span>
              <div>
                <div style={s.projetBannerNom}>{projetSelectionne?.nomProjet}</div>
                <div style={s.projetBannerMeta}>
                  {projetSelectionne?.numProjet && <span>N° {projetSelectionne.numProjet}</span>}
                  {projetSelectionne?.lieu && <span> • 📍 {projetSelectionne.lieu}</span>}
                  {projetSelectionne?.entreprise && <span> • 🏢 {projetSelectionne.entreprise}</span>}
                </div>
              </div>
            </div>
            <div style={s.projetBannerStats}>
              <span style={s.projetBannerStat}>
                <strong>{journaux.length}</strong> journal(aux)
              </span>
            </div>
          </div>

          {loadingJournaux ? (
            <div style={s.center}>Chargement des journaux...</div>
          ) : journaux.length === 0 ? (
            <div style={s.emptyState}>
              <span style={s.emptyIcon}>📋</span>
              <p style={s.emptyTitle}>Aucun journal pour ce projet</p>
              <p style={s.emptyText}>Créez le premier journal de chantier pour {projetSelectionne?.nomProjet}.</p>
              <button style={s.btnPrimary} onClick={() => setVue("nouveau")}>
                + Créer un journal
              </button>
            </div>
          ) : (
            <div style={s.grid}>
              {journaux.map((j) => (
                <div key={j.id} style={s.journalCard}>
                  <div style={s.journalCardHeader}>
                    <div style={s.journalDate}>
                      {j.date ? new Date(j.date).toLocaleDateString("fr-DZ", { weekday: "long", year: "numeric", month: "long", day: "numeric" }) : "—"}
                    </div>
                    <span style={s.tempsBadge}>{j.temps || "—"}</span>
                  </div>
                  <div style={s.journalMeta}>{j.entreprise}</div>
                  <div style={s.journalStats}>
                    <span>👷 {j.personnel?.length || 0} postes</span>
                    <span>🔧 {j.materiel?.length || 0} engins</span>
                    <span>🏗️ {j.travaux?.length || 0} travaux</span>
                  </div>
                  <div style={s.journalFooter}>
                    <span style={s.journalAuthor}>Par : {j.createdByName || "—"}</span>
                    <span style={s.journalHoraires}>{j.horaireDebut} — {j.horaireFin}</span>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                    <button style={s.btnSecondary} onClick={() => printEntry(j)}>🖨️ Aperçu / PDF</button>
                    {canEdit && <button style={s.btnSecondary} onClick={() => startEdit(j)}>✏️ Modifier</button>}
                    {canDelete && <button style={{ ...s.btnSecondary, color: "#ef4444" }} onClick={() => handleDelete(j)}>🗑 Supprimer</button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========== VUE FORMULAIRE ========== */}
      {vue === "nouveau" && (
        <div style={s.content}>

          {/* Banner projet */}
          <div style={s.projetBanner}>
            <div style={s.projetBannerLeft}>
              <span style={s.projetBannerIcon}>📋</span>
              <div>
                <div style={s.projetBannerNom}>{projetSelectionne?.nomProjet}</div>
                <div style={s.projetBannerMeta}>Nouveau journal de chantier</div>
              </div>
            </div>
          </div>

          {/* Informations générales */}
          <div style={s.card}>
            <h2 style={s.sectionTitle}>📋 Informations générales</h2>
            <div style={s.grid3}>
              <div style={s.field}>
                <label style={s.label}>Entreprise *</label>
                <input name="entreprise" type="text" style={s.input}
                  placeholder="Nom de l'entreprise"
                  value={form.entreprise} onChange={handleFormChange} />
              </div>
              <div style={s.field}>
                <label style={s.label}>Mission de Contrôle</label>
                <input name="missionControle" type="text" style={s.input}
                  placeholder="Bureau de contrôle"
                  value={form.missionControle} onChange={handleFormChange} />
              </div>
              <div style={s.field}>
                <label style={s.label}>Date *</label>
                <input name="date" type="date" style={s.input}
                  value={form.date} onChange={handleFormChange} />
              </div>
              <div style={s.field}>
                <label style={s.label}>Conditions météo</label>
                <select name="temps" style={s.input} value={form.temps} onChange={handleFormChange}>
                  {TEMPS_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div style={s.field}>
                <label style={s.label}>Début des travaux</label>
                <input name="horaireDebut" type="time" style={s.input}
                  value={form.horaireDebut} onChange={handleFormChange} />
              </div>
              <div style={s.field}>
                <label style={s.label}>Fin des travaux</label>
                <input name="horaireFin" type="time" style={s.input}
                  value={form.horaireFin} onChange={handleFormChange} />
              </div>
            </div>
          </div>

          {/* Personnel */}
          <div style={{ ...s.card, marginTop: 20 }}>
            <div style={s.sectionHeader}>
              <h2 style={s.sectionTitle}>👷 Personnel</h2>
              <button style={s.btnAdd} onClick={addPersonnel}>+ Ajouter</button>
            </div>
            <div style={s.tableWrapper}>
              <table style={s.table}>
                <thead><tr style={s.thead}>
                  <th style={s.th}>Poste / Qualification</th>
                  <th style={s.th}>Nombre</th>
                  <th style={s.th}></th>
                </tr></thead>
                <tbody>
                  {personnel.map((p, i) => (
                    <tr key={i} style={s.tr}>
                      <td style={s.td}><input style={s.inputSm} type="text" placeholder="Maçon, Ferrailleur..." value={p.poste} onChange={(e) => updatePersonnel(i, "poste", e.target.value)} /></td>
                      <td style={s.td}><input style={{ ...s.inputSm, width: 80 }} type="number" min="0" value={p.nombre} onChange={(e) => updatePersonnel(i, "nombre", e.target.value)} /></td>
                      <td style={s.td}>{personnel.length > 1 && <button style={s.deleteBtn} onClick={() => removePersonnel(i)}>🗑</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={s.totalRow}>Total : <strong>{personnel.reduce((s, p) => s + parseInt(p.nombre || 0), 0)} personnes</strong></div>
          </div>

          {/* Matériel */}
          <div style={{ ...s.card, marginTop: 20 }}>
            <div style={s.sectionHeader}>
              <h2 style={s.sectionTitle}>🔧 Matériel & Engins</h2>
              <button style={s.btnAdd} onClick={addMateriel}>+ Ajouter</button>
            </div>
            <div style={s.tableWrapper}>
              <table style={s.table}>
                <thead><tr style={s.thead}>
                  <th style={s.th}>Désignation</th><th style={s.th}>Quantité</th><th style={s.th}>État</th><th style={s.th}></th>
                </tr></thead>
                <tbody>
                  {materiel.map((m, i) => (
                    <tr key={i} style={s.tr}>
                      <td style={s.td}><input style={s.inputSm} type="text" placeholder="Pelleteuse..." value={m.designation} onChange={(e) => updateMateriel(i, "designation", e.target.value)} /></td>
                      <td style={s.td}><input style={{ ...s.inputSm, width: 80 }} type="number" min="0" value={m.quantite} onChange={(e) => updateMateriel(i, "quantite", e.target.value)} /></td>
                      <td style={s.td}>
                        <select style={{ ...s.inputSm, width: 120 }} value={m.etat} onChange={(e) => updateMateriel(i, "etat", e.target.value)}>
                          <option value="marche">En marche</option>
                          <option value="immobilise">Immobilisé</option>
                          <option value="panne">En panne</option>
                        </select>
                      </td>
                      <td style={s.td}>{materiel.length > 1 && <button style={s.deleteBtn} onClick={() => removeMateriel(i)}>🗑</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Approvisionnement */}
          <div style={{ ...s.card, marginTop: 20 }}>
            <div style={s.sectionHeader}>
              <h2 style={s.sectionTitle}>📦 Approvisionnement</h2>
              <button style={s.btnAdd} onClick={addAppro}>+ Ajouter</button>
            </div>
            <div style={s.tableWrapper}>
              <table style={s.table}>
                <thead><tr style={s.thead}>
                  <th style={s.th}>Désignation</th><th style={s.th}>Quantité</th><th style={s.th}>Unité</th><th style={s.th}></th>
                </tr></thead>
                <tbody>
                  {approvisionnement.map((a, i) => (
                    <tr key={i} style={s.tr}>
                      <td style={s.td}><input style={s.inputSm} type="text" placeholder="Ciment, Sable..." value={a.designation} onChange={(e) => updateAppro(i, "designation", e.target.value)} /></td>
                      <td style={s.td}><input style={{ ...s.inputSm, width: 80 }} type="number" min="0" value={a.quantite} onChange={(e) => updateAppro(i, "quantite", e.target.value)} /></td>
                      <td style={s.td}><input style={{ ...s.inputSm, width: 80 }} type="text" placeholder="T, m³..." value={a.unite} onChange={(e) => updateAppro(i, "unite", e.target.value)} /></td>
                      <td style={s.td}>{approvisionnement.length > 1 && <button style={s.deleteBtn} onClick={() => removeAppro(i)}>🗑</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Travaux */}
          <div style={{ ...s.card, marginTop: 20 }}>
            <div style={s.sectionHeader}>
              <h2 style={s.sectionTitle}>🏗️ Travaux réalisés</h2>
              <button style={s.btnAdd} onClick={addTravaux}>+ Ajouter</button>
            </div>
            <div style={s.tableWrapper}>
              <table style={s.table}>
                <thead><tr style={s.thead}>
                  <th style={s.th}>Désignation</th><th style={s.th}>Localisation / PK</th><th style={s.th}>Observations</th><th style={s.th}></th>
                </tr></thead>
                <tbody>
                  {travaux.map((t, i) => (
                    <tr key={i} style={s.tr}>
                      <td style={s.td}><input style={s.inputSm} type="text" placeholder="Coulage dalle..." value={t.designation} onChange={(e) => updateTravaux(i, "designation", e.target.value)} /></td>
                      <td style={s.td}><input style={{ ...s.inputSm, width: 120 }} type="text" placeholder="Zone A, PK 12+500" value={t.localisation} onChange={(e) => updateTravaux(i, "localisation", e.target.value)} /></td>
                      <td style={s.td}><input style={s.inputSm} type="text" placeholder="Observations..." value={t.observations} onChange={(e) => updateTravaux(i, "observations", e.target.value)} /></td>
                      <td style={s.td}>{travaux.length > 1 && <button style={s.deleteBtn} onClick={() => removeTravaux(i)}>🗑</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Instructions */}
          <div style={{ ...s.card, marginTop: 20 }}>
            <h2 style={s.sectionTitle}>📝 Instructions & Observations</h2>
            <div style={s.grid2}>
              <div style={s.field}>
                <label style={s.label}>Instructions du Maître de l'Ouvrage</label>
                <textarea name="instructionsOuvrage" style={s.textarea} rows={4} value={form.instructionsOuvrage} onChange={handleFormChange} />
              </div>
              <div style={s.field}>
                <label style={s.label}>Instructions de la Mission de Contrôle</label>
                <textarea name="instructionsControle" style={s.textarea} rows={4} value={form.instructionsControle} onChange={handleFormChange} />
              </div>
            </div>
            <div style={{ ...s.field, marginTop: 16 }}>
              <label style={s.label}>Observations générales</label>
              <textarea name="observations" style={s.textarea} rows={3} value={form.observations} onChange={handleFormChange} />
            </div>
          </div>

          <div style={s.formFooter}>
            <button style={s.btnSecondary} onClick={() => { setVue("liste"); resetForm(); }}>Annuler</button>
            <button style={s.btnOutline} onClick={handlePrint}>🖨️ Aperçu impression</button>
            <button style={s.btnPrimary} onClick={handleSave} disabled={saving}>
              {saving ? "Enregistrement..." : "💾 Enregistrer le journal"}
            </button>
          </div>
        </div>
      )}
      </div>
    </>
  );
}

const s = {
  page: { minHeight: "100vh", background: C.bg, fontFamily: "'Inter', -apple-system, sans-serif" },
  header: { background: C.white, borderBottom: `1px solid ${C.border}`, padding: "20px 32px", display: "flex", justifyContent: "space-between", alignItems: "center" },
  breadcrumb: { fontSize: 13, color: C.muted, marginBottom: 6 },
  breadcrumbLink: { color: C.primary, cursor: "pointer", fontWeight: 600 },
  breadcrumbSep: { margin: "0 8px" },
  title: { fontSize: 22, fontWeight: 700, color: C.text, margin: 0 },
  subtitle: { fontSize: 13, color: C.muted, marginTop: 4 },
  headerActions: { display: "flex", gap: 12 },
  btnPrimary: { padding: "10px 20px", background: C.primary, color: C.white, border: "none", borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" },
  btnSecondary: { padding: "10px 20px", background: C.white, color: C.text, border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" },
  btnOutline: { padding: "10px 20px", background: "transparent", color: C.primary, border: `1.5px solid ${C.primary}`, borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" },
  btnAdd: { padding: "6px 14px", background: C.bg, color: C.primary, border: `1.5px solid ${C.primary}`, borderRadius: 6, fontSize: 13, fontWeight: 600, cursor: "pointer" },
  content: { padding: 32, maxWidth: 1100, margin: "0 auto" },
  card: { background: C.white, borderRadius: 12, padding: 28, boxShadow: "0 1px 8px rgba(0,0,0,0.06)", border: `1px solid ${C.border}` },
  sectionTitle: { fontSize: 15, fontWeight: 700, color: C.text, margin: "0 0 16px 0" },
  sectionHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  grid3: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 },
  grid2: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 },
  field: { marginBottom: 4 },
  label: { display: "block", fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6 },
  input: { width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, outline: "none", boxSizing: "border-box", background: C.white },
  inputSm: { width: "100%", padding: "6px 8px", border: `1.5px solid ${C.border}`, borderRadius: 6, fontSize: 13, outline: "none", background: C.white },
  textarea: { width: "100%", padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, outline: "none", boxSizing: "border-box", background: C.white, resize: "vertical", fontFamily: "inherit" },
  tableWrapper: { overflowX: "auto", borderRadius: 8, border: `1px solid ${C.border}` },
  table: { width: "100%", borderCollapse: "collapse" },
  thead: { background: C.bg },
  th: { padding: "10px 14px", textAlign: "left", fontSize: 12, fontWeight: 700, color: C.muted, textTransform: "uppercase", borderBottom: `1px solid ${C.border}` },
  tr: { borderBottom: `1px solid ${C.border}` },
  td: { padding: "8px 12px", fontSize: 14, color: C.text, verticalAlign: "middle" },
  deleteBtn: { background: "none", border: "none", cursor: "pointer", fontSize: 16, color: C.danger, padding: 4 },
  totalRow: { marginTop: 10, fontSize: 13, color: C.muted, textAlign: "right" },
  formFooter: { display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 24 },
  center: { textAlign: "center", padding: 60, color: C.muted },
  emptyState: { textAlign: "center", padding: 80 },
  emptyIcon: { fontSize: 56, display: "block", marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: 700, color: C.text, marginBottom: 8 },
  emptyText: { fontSize: 14, color: C.muted, marginBottom: 24 },
  grid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 },
  journalCard: { background: C.white, borderRadius: 12, padding: 20, border: `1px solid ${C.border}`, boxShadow: "0 1px 6px rgba(0,0,0,0.05)" },
  journalCardHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  journalDate: { fontSize: 12, color: C.muted, fontWeight: 600 },
  tempsBadge: { fontSize: 11, padding: "3px 8px", background: "#eff6ff", color: C.primary, borderRadius: 20, fontWeight: 600 },
  journalMeta: { fontSize: 13, color: C.muted, marginBottom: 12 },
  journalStats: { display: "flex", gap: 12, fontSize: 12, color: C.muted, marginBottom: 12 },
  journalFooter: { display: "flex", justifyContent: "space-between", fontSize: 12, color: C.muted, borderTop: `1px solid ${C.border}`, paddingTop: 10 },
  journalAuthor: { fontStyle: "italic" },
  journalHoraires: { fontWeight: 600 },
  // Sélection projet
  selectionCard: { background: C.white, borderRadius: 16, padding: 48, boxShadow: "0 4px 24px rgba(0,0,0,0.08)", border: `1px solid ${C.border}`, maxWidth: 800, margin: "0 auto" },
  selectionHeader: { textAlign: "center", marginBottom: 40 },
  selectionIcon: { fontSize: 56, display: "block", marginBottom: 16 },
  selectionTitle: { fontSize: 26, fontWeight: 700, color: C.text, marginBottom: 10, marginTop: 0 },
  selectionSubtitle: { fontSize: 15, color: C.muted, marginTop: 0 },
  rouletteWrapper: { width: "100%" },
  rouletteLabel: { display: "block", fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 10 },
  roulette: { width: "100%", padding: "14px 18px", border: `2px solid ${C.primary}`, borderRadius: 10, fontSize: 16, fontWeight: 600, color: C.text, background: C.white, outline: "none", cursor: "pointer", marginBottom: 8 },
  ouDivider: { textAlign: "center", margin: "24px 0 20px", position: "relative" },
  ouText: { background: C.white, padding: "0 16px", fontSize: 13, color: C.muted, position: "relative", zIndex: 1 },
  projetGrid: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16, marginTop: 8 },
  projetCard: { border: `1.5px solid ${C.border}`, borderRadius: 10, padding: 18, cursor: "pointer", transition: "all 0.2s", background: C.bg },
  projetCardIcon: { fontSize: 24, marginBottom: 8 },
  projetCardNum: { fontSize: 12, color: C.muted, fontWeight: 600, marginBottom: 4 },
  projetCardNom: { fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 8 },
  projetCardMeta: { display: "flex", gap: 12, fontSize: 12, color: C.muted, marginBottom: 10 },
  projetCardBtn: { fontSize: 13, color: C.primary, fontWeight: 600 },
  // Banner projet actif
  projetBanner: { background: C.primary, borderRadius: 12, padding: "16px 24px", marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center" },
  projetBannerLeft: { display: "flex", alignItems: "center", gap: 14 },
  projetBannerIcon: { fontSize: 28 },
  projetBannerNom: { fontSize: 16, fontWeight: 700, color: C.white },
  projetBannerMeta: { fontSize: 13, color: "rgba(255,255,255,0.7)", marginTop: 2 },
  projetBannerStats: { display: "flex", gap: 16 },
  projetBannerStat: { fontSize: 14, color: "rgba(255,255,255,0.9)" },
  toast: { position: "fixed", bottom: 24, right: 24, color: C.white, padding: "12px 20px", borderRadius: 10, fontSize: 14, fontWeight: 600, zIndex: 9999, boxShadow: "0 4px 20px rgba(0,0,0,0.2)" },
};