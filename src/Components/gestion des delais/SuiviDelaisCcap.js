import React, { useEffect, useMemo, useState } from "react";
import { db } from "../../firebase";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import ProjectSelector from "../shared/ProjectSelector";

import {
  CATEGORIES,
  STATUTS,
  normaliserArret,
  validerArret,
  joursArret,
  estRetenu,
  calculerDelais,
  fmtDateFr,
} from "./delaisCalcul";

import { exportDelaisPdf } from "./delaisPdf";

const todayIso = () => {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10);
};

const initialArret = {
  categorie: "autre",
  os: "",
  dateDebut: "",
  dateFin: "",
  motif: "",
  imputable: true,
  statut: "en_attente",
};

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f1f5f9",
    padding: "24px",
    fontFamily: "Arial, sans-serif",
    color: "#1e293b",
  },
  container: { maxWidth: 1250, margin: "0 auto" },
  header: {
    background: "#1e3a5f",
    color: "#fff",
    padding: "24px",
    borderRadius: 12,
    marginBottom: 20,
  },
  card: {
    background: "#fff",
    padding: 20,
    borderRadius: 12,
    marginBottom: 18,
    boxShadow: "0 2px 8px rgba(15,23,42,.06)",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))",
    gap: 14,
  },
  kpi: {
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    padding: 16,
    borderRadius: 10,
  },
  label: {
    display: "block",
    fontSize: 13,
    fontWeight: 600,
    marginBottom: 6,
  },
  input: {
    width: "100%",
    padding: 10,
    border: "1px solid #cbd5e1",
    borderRadius: 7,
    boxSizing: "border-box",
    background: "#fff",
  },
  button: {
    padding: "10px 16px",
    border: 0,
    borderRadius: 7,
    cursor: "pointer",
    fontWeight: 600,
  },
  primary: { background: "#1e3a5f", color: "#fff" },
  secondary: { background: "#e2e8f0", color: "#1e293b" },
  danger: { background: "#fee2e2", color: "#991b1b" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: {
    textAlign: "left",
    padding: 11,
    background: "#f1f5f9",
    borderBottom: "1px solid #cbd5e1",
  },
  td: { padding: 11, borderBottom: "1px solid #e2e8f0" },
};

export default function SuiviDelaisCcap() {
  const [projet, setProjet] = useState(null);
  const [arrets, setArrets] = useState([]);
  const [historique, setHistorique] = useState([]);
  const [arretForm, setArretForm] = useState(initialArret);
  const [editingId, setEditingId] = useState(null);

  const [dateAchevementReelle, setDateAchevementReelle] = useState("");
  const [montantTTC, setMontantTTC] = useState("");
  const [diviseurPenalite, setDiviseurPenalite] = useState(2000);
  const [plafondPourcent, setPlafondPourcent] = useState(5);
  const [fraisEntrepreneur, setFraisEntrepreneur] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!projet?.id) return;

    let active = true;

    const chargerDonnees = async () => {
      setLoading(true);
      setMessage("");

      try {
        const ref = doc(db, "deadlines", projet.id);
        const snap = await getDoc(ref);

        if (!active) return;

        if (snap.exists()) {
          const data = snap.data();

          setArrets(
            (data.arretsCcap || []).map((a) => normaliserArret(a))
          );
          setHistorique(data.historiqueCcap || []);
          setDateAchevementReelle(data.dateAchevementReelle || "");
          setMontantTTC(data.montantTTCCcap ?? projet.montantTTC ?? "");
          setDiviseurPenalite(data.diviseurPenalite ?? 2000);
          setPlafondPourcent(data.plafondPourcent ?? 5);
          setFraisEntrepreneur(data.fraisEntrepreneur ?? "");
        } else {
          setArrets([]);
          setHistorique([]);
          setDateAchevementReelle("");
          setMontantTTC(projet.montantTTC ?? "");
          setDiviseurPenalite(2000);
          setPlafondPourcent(5);
          setFraisEntrepreneur("");
        }

        setArretForm(initialArret);
        setEditingId(null);
      } catch (error) {
        console.error("Erreur de chargement du suivi des délais :", error);
        setMessage("Impossible de charger les données du suivi.");
      } finally {
        if (active) setLoading(false);
      }
    };

    chargerDonnees();

    return () => {
      active = false;
    };
  }, [projet]);

  const dateDebut = projet?.dateDemarrage || "";
  const delaiJours = Number(projet?.delais || 0);

  const calcul = useMemo(() => {
    if (!dateDebut || !delaiJours) return null;

    return calculerDelais({
      dateDebut,
      delaiJours,
      arrets,
      dateAchevementReelle,
      aujourdhui: todayIso(),
      montantTTC,
      diviseurPenalite,
      plafondPourcent,
      fraisEntrepreneur,
    });
  }, [
    dateDebut,
    delaiJours,
    arrets,
    dateAchevementReelle,
    montantTTC,
    diviseurPenalite,
    plafondPourcent,
    fraisEntrepreneur,
  ]);

  const ajouterOuModifierArret = () => {
    const erreur = validerArret(arretForm);

    if (erreur) {
      setMessage(erreur);
      return;
    }

    const nouvelArret = normaliserArret({
      ...arretForm,
      id: editingId || `arret-${Date.now()}`,
    });

    if (editingId) {
      setArrets((previous) =>
        previous.map((a) => (a.id === editingId ? nouvelArret : a))
      );
      setMessage("Arrêt modifié. Pensez à enregistrer.");
    } else {
      setArrets((previous) => [...previous, nouvelArret]);
      setMessage("Arrêt ajouté. Pensez à enregistrer.");
    }

    setArretForm(initialArret);
    setEditingId(null);
  };

  const modifierArret = (arret) => {
    setArretForm({
      ...initialArret,
      ...arret,
      imputable: arret.imputable !== false,
    });
    setEditingId(arret.id);
    setMessage("");
  };

  const supprimerArret = (id) => {
    if (!window.confirm("Confirmer la suppression de cet arrêt ?")) return;

    setArrets((previous) => previous.filter((a) => a.id !== id));

    if (editingId === id) {
      setEditingId(null);
      setArretForm(initialArret);
    }

    setMessage("Arrêt supprimé. Pensez à enregistrer.");
  };

  const enregistrer = async () => {
    if (!projet?.id) return;

    setSaving(true);
    setMessage("");

    try {
      const ref = doc(db, "deadlines", projet.id);
      const snap = await getDoc(ref);
      const ancienHistorique = snap.exists()
        ? snap.data().historiqueCcap || []
        : historique;

      const evenement = {
        date: new Date().toISOString(),
        action: "Enregistrement du suivi contractuel",
        nombreArrets: arrets.length,
      };

      await setDoc(
        ref,
        {
          projetId: projet.id,
          projetInfo: {
            nomProjet: projet.nomProjet || projet.name || "",
            numProjet: projet.numProjet || "",
            dateDemarrage: dateDebut,
            delaisInitial: delaiJours,
          },
          arretsCcap: arrets,
          historiqueCcap: [...ancienHistorique, evenement],
          dateAchevementReelle,
          montantTTCCcap: montantTTC,
          diviseurPenalite: Number(diviseurPenalite),
          plafondPourcent: Number(plafondPourcent),
          fraisEntrepreneur,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setHistorique([...ancienHistorique, evenement]);
      setMessage("Suivi contractuel enregistré avec succès.");
    } catch (error) {
      console.error("Erreur d'enregistrement :", error);
      setMessage("Échec de l'enregistrement. Consultez la console.");
    } finally {
      setSaving(false);
    }
  };

  const exporterPdf = () => {
    if (!projet || !calcul) {
      setMessage("Sélectionnez un projet avec une date de démarrage et un délai valide.");
      return;
    }

    try {
      exportDelaisPdf({
        projet,
        dateDebut,
        delaiJours,
        calcul,
        arrets,
        historique,
        dateAchevementReelle,
        aujourdhui: todayIso(),
        referenceFrais: "CCAP art. 48-2",
      });
    } catch (error) {
      console.error("Erreur export PDF :", error);
      setMessage("Impossible de générer le rapport PDF.");
    }
  };

  const valeur = (v) =>
    v === null || v === undefined || v === "" ? "—" : v;

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <header style={styles.header}>
          <h1 style={{ margin: 0 }}>Gestion des délais contractuels</h1>
          <p style={{ marginBottom: 0, opacity: 0.85 }}>
            Suivi des délais, arrêts de chantier et pénalités – CCAP
          </p>
        </header>

        {!projet ? (
          <ProjectSelector
            moduleTitle="Gestion des délais"
            moduleIcon="⏱️"
            moduleDesc="Sélectionnez le projet dont vous souhaitez suivre les délais contractuels."
            onSelect={setProjet}
          />
        ) : (
          <>
            <section style={styles.card}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <h2 style={{ marginTop: 0 }}>{projet.nomProjet || projet.name || "Projet sélectionné"}</h2>
                  <div>Référence : {valeur(projet.numProjet)}</div>
                  <div>Date de démarrage : {valeur(dateDebut)}</div>
                  <div>Délai initial : {delaiJours || "—"} jours</div>
                </div>
                <button
                  style={{ ...styles.button, ...styles.secondary }}
                  onClick={() => setProjet(null)}
                >
                  Changer de projet
                </button>
              </div>
            </section>

            {loading ? (
              <section style={styles.card}>Chargement des données du projet...</section>
            ) : (
              <>
                <section style={styles.card}>
                  <h2>Situation contractuelle</h2>
                  <div style={styles.grid}>
                    <div style={styles.kpi}>
                      <small>Délai initial</small>
                      <h2>{delaiJours} jours</h2>
                    </div>
                    <div style={styles.kpi}>
                      <small>Jours d'arrêt retenus</small>
                      <h2>{calcul?.joursRetenus ?? "—"}</h2>
                    </div>
                    <div style={styles.kpi}>
                      <small>Jours de retard</small>
                      <h2>{calcul?.joursRetard ?? "—"}</h2>
                    </div>
                    <div style={styles.kpi}>
                      <small>Pénalités estimées</small>
                      <h2>{calcul?.penaliteEstimee ?? "—"}</h2>
                    </div>
                  </div>

                  {calcul && (
                    <div style={{ marginTop: 16, lineHeight: 1.9 }}>
                      <div>Fin initiale : <strong>{calcul.finInitiale || "—"}</strong></div>
                      <div>Fin actualisée : <strong>{calcul.finActualisee || "—"}</strong></div>
                      <div>Situation : <strong>{calcul.joursRetard > 0 ? "Retard" : "Dans les délais ou en avance"}</strong></div>
                      <div>Total des incidences : <strong>{valeur(calcul.totalIncidences)}</strong></div>
                    </div>
                  )}
                </section>

                <section style={styles.card}>
                  <h2>Enregistrement des arrêts de chantier</h2>

                  <div style={styles.grid}>
                    <div>
                      <label style={styles.label}>Catégorie</label>
                      <select
                        style={styles.input}
                        value={arretForm.categorie}
                        onChange={(e) => setArretForm({ ...arretForm, categorie: e.target.value })}
                      >
                        {Object.entries(CATEGORIES).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label style={styles.label}>Référence de l'ordre de service</label>
                      <input
                        style={styles.input}
                        value={arretForm.os}
                        onChange={(e) => setArretForm({ ...arretForm, os: e.target.value })}
                        placeholder="Ex. : O.S. n° 18/2025"
                      />
                    </div>

                    <div>
                      <label style={styles.label}>Date de début</label>
                      <input
                        type="date"
                        style={styles.input}
                        value={arretForm.dateDebut}
                        onChange={(e) => setArretForm({ ...arretForm, dateDebut: e.target.value })}
                      />
                    </div>

                    <div>
                      <label style={styles.label}>Date de fin</label>
                      <input
                        type="date"
                        style={styles.input}
                        value={arretForm.dateFin || ""}
                        onChange={(e) => setArretForm({ ...arretForm, dateFin: e.target.value })}
                      />
                      <small>Pour une suspension en cours, laissez vide.</small>
                    </div>

                    <div>
                      <label style={styles.label}>Statut</label>
                      <select
                        style={styles.input}
                        value={arretForm.statut}
                        onChange={(e) => setArretForm({ ...arretForm, statut: e.target.value })}
                      >
                        {Object.entries(STATUTS).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label style={styles.label}>Imputabilité</label>
                      <select
                        style={styles.input}
                        value={arretForm.imputable ? "entreprise" : "non-entreprise"}
                        onChange={(e) => setArretForm({
                          ...arretForm,
                          imputable: e.target.value === "entreprise",
                        })}
                      >
                        <option value="entreprise">Imputable à l'entreprise</option>
                        <option value="non-entreprise">Non imputable à l'entreprise</option>
                      </select>
                    </div>
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <label style={styles.label}>Motif et observations</label>
                    <textarea
                      style={{ ...styles.input, minHeight: 75, resize: "vertical" }}
                      value={arretForm.motif}
                      onChange={(e) => setArretForm({ ...arretForm, motif: e.target.value })}
                      placeholder="Décrire le motif de l'arrêt..."
                    />
                  </div>

                  <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
                    <button
                      style={{ ...styles.button, ...styles.primary }}
                      onClick={ajouterOuModifierArret}
                    >
                      {editingId ? "Enregistrer la modification" : "Ajouter l'arrêt"}
                    </button>
                    {editingId && (
                      <button
                        style={{ ...styles.button, ...styles.secondary }}
                        onClick={() => {
                          setEditingId(null);
                          setArretForm(initialArret);
                        }}
                      >
                        Annuler la modification
                      </button>
                    )}
                  </div>
                </section>

                <section style={styles.card}>
                  <h2>Registre des arrêts</h2>
                  <div style={{ overflowX: "auto" }}>
                    <table style={styles.table}>
                      <thead>
                        <tr>
                          <th style={styles.th}>Catégorie</th>
                          <th style={styles.th}>O.S.</th>
                          <th style={styles.th}>Début</th>
                          <th style={styles.th}>Fin</th>
                          <th style={styles.th}>Durée</th>
                          <th style={styles.th}>Imputabilité</th>
                          <th style={styles.th}>Statut</th>
                          <th style={styles.th}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {arrets.length === 0 ? (
                          <tr><td style={styles.td} colSpan="8">Aucun arrêt enregistré.</td></tr>
                        ) : arrets.map((a) => (
                          <tr key={a.id}>
                            <td style={styles.td}>{CATEGORIES[a.categorie] || a.categorie}</td>
                            <td style={styles.td}>{a.os || "—"}</td>
                            <td style={styles.td}>{a.dateDebut || "—"}</td>
                            <td style={styles.td}>{a.dateFin || "En cours"}</td>
                            <td style={styles.td}>{joursArret(a, todayIso())}</td>
                            <td style={styles.td}>{a.imputable ? "Entreprise" : "Non imputable"}</td>
                            <td style={styles.td}>{STATUTS[a.statut] || a.statut}</td>
                            <td style={styles.td}>
                              <div style={{ display: "flex", gap: 6 }}>
                                <button style={{ ...styles.button, ...styles.secondary }} onClick={() => modifierArret(a)}>Modifier</button>
                                <button style={{ ...styles.button, ...styles.danger }} onClick={() => supprimerArret(a.id)}>Supprimer</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section style={styles.card}>
                  <h2>Paramètres contractuels et financiers</h2>
                  <div style={styles.grid}>
                    <div>
                      <label style={styles.label}>Montant TTC du marché (DA)</label>
                      <input style={styles.input} type="number" min="0" value={montantTTC} onChange={(e) => setMontantTTC(e.target.value)} />
                    </div>
                    <div>
                      <label style={styles.label}>Diviseur de pénalité</label>
                      <input style={styles.input} type="number" min="1" value={diviseurPenalite} onChange={(e) => setDiviseurPenalite(e.target.value)} />
                    </div>
                    <div>
                      <label style={styles.label}>Plafond de pénalité (%)</label>
                      <input style={styles.input} type="number" min="0" value={plafondPourcent} onChange={(e) => setPlafondPourcent(e.target.value)} />
                      <small>0 = sans plafond, selon le moteur de calcul.</small>
                    </div>
                    <div>
                      <label style={styles.label}>Frais à la charge de l'entrepreneur (DA)</label>
                      <input style={styles.input} type="number" min="0" value={fraisEntrepreneur} onChange={(e) => setFraisEntrepreneur(e.target.value)} />
                    </div>
                    <div>
                      <label style={styles.label}>Date d'achèvement réel</label>
                      <input style={styles.input} type="date" value={dateAchevementReelle} onChange={(e) => setDateAchevementReelle(e.target.value)} />
                    </div>
                  </div>
                </section>

                <section style={styles.card}>
                  <h2>Historique des opérations</h2>
                  {historique.length === 0 ? (
                    <p>Aucun historique enregistré.</p>
                  ) : (
                    <ul>
                      {historique.slice().reverse().map((h, i) => (
                        <li key={`${h.date || "event"}-${i}`}>
                          {h.date ? new Date(h.date).toLocaleString("fr-FR") : "Date inconnue"}
                          {" — "}{h.action || "Opération"}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section style={styles.card}>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button
                      style={{ ...styles.button, ...styles.primary }}
                      onClick={enregistrer}
                      disabled={saving}
                    >
                      {saving ? "Enregistrement..." : "Enregistrer le suivi"}
                    </button>
                    <button
                      style={{ ...styles.button, ...styles.secondary }}
                      onClick={exporterPdf}
                    >
                      Exporter le rapport PDF
                    </button>
                  </div>
                  {message && (
                    <p role="status" style={{ marginTop: 14, fontWeight: 600 }}>
                      {message}
                    </p>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
