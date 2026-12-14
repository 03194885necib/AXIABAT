// Export PDF de la situation des délais (jspdf + jspdf-autotable).
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { CATEGORIES, STATUTS, normaliserArret, joursArret, estRetenu, fmtDateFr } from "./delaisCalcul";

// Polices standard de jsPDF : Latin-1 uniquement. On remplace les signes typographiques courants.
const t = (v) =>
  String(v === undefined || v === null ? "" : v)
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[^\u0020-\u00ff]/g, "?");
const nb = (n) =>
  t((Number.isFinite(n) ? n : 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = (x) => t(((Number.isFinite(x) ? x : 0) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " %");

export function exportDelaisPdf({
  projet = {},
  dateDebut,
  delaiJours,
  calcul,
  arrets = [],
  historique = [],
  dateAchevementReelle = "",
  dateReceptionProvisoire = "",
  aujourdhui = "",
  referenceFrais = "CCAP art. 48-2",
  noteFrais = ""
}) {
  const pdf = new jsPDF();
  const bleu = [21, 101, 192];
  const suite = () => pdf.lastAutoTable.finalY + 8;

  pdf.setFontSize(15);
  pdf.text(t("Situation des delais - " + (projet.nomProjet || projet.name || "")), 14, 16);
  pdf.setFontSize(9);
  pdf.text(t("Edite le " + fmtDateFr(aujourdhui)), 14, 22);

  // 1. Synthèse
  autoTable(pdf, {
    startY: 26,
    head: [["Synthese des delais", ""]],
    body: [
      ["Maitre d'ouvrage (MO)", t(projet.banque || "-")],
      ["Entreprise", t(projet.entreprise || "-")],
      ["Date de commencement", fmtDateFr(dateDebut)],
      ["Delai contractuel initial (jours)", t(delaiJours)],
      ["Date de fin initiale", fmtDateFr(calcul.finInitiale)],
      ["Jours d'arret retenus", t(calcul.joursRetenus)],
      ["Date de fin actualisee", fmtDateFr(calcul.finActualisee)],
      [dateAchevementReelle ? "Date d'achevement reelle" : "Situation au", fmtDateFr(dateAchevementReelle || aujourdhui)],
      ["Date de reception provisoire", dateReceptionProvisoire ? fmtDateFr(dateReceptionProvisoire) : "-"],
      ["Jours de retard", t(calcul.joursRetard)],
      ["Jours d'avance", t(calcul.joursAvance)],
      ["Jours ecoules (hors arrets retenus)", t(calcul.joursEcoules)],
      ["Avancement du delai", pct(calcul.avancementDelai)],
    ],
    styles: { fontSize: 9 }, headStyles: { fillColor: bleu },
    columnStyles: { 0: { cellWidth: 75, fontStyle: "bold" } },
  });

  // 2. Arrêts
  const lignes = arrets.map(normaliserArret);
  autoTable(pdf, {
    startY: suite(),
    head: [["Categorie", "O.S", "Du", "Au", "Jours", "Imputable entreprise", "Statut", "Retenu", "Motif"]],
    body: lignes.map((a) => [
      t(CATEGORIES[a.categorie]), t(a.os || "-"), fmtDateFr(a.dateDebut),
      a.dateFin ? fmtDateFr(a.dateFin) : "en cours", t(joursArret(a, aujourdhui)),
      a.imputableEntreprise ? "Oui" : "Non", t(STATUTS[a.statut]), estRetenu(a) ? "Oui" : "Non", t(a.motif || ""),
    ]),
    foot: [[
      { content: "Total des jours retenus (methode du modele Excel)", colSpan: 4 },
      t(calcul.joursRetenus), "", "", "", "",
    ]],
    styles: { fontSize: 8 }, headStyles: { fillColor: bleu },
    footStyles: { fillColor: [235, 235, 235], textColor: 20 },
    columnStyles: { 4: { halign: "right" } },
  });
  autoTable(pdf, {
    startY: suite(),
    head: [["Jours retenus par categorie", "Jours"]],
    body: Object.keys(CATEGORIES).map((k) => [t(CATEGORIES[k]), t(calcul.parCategorie[k])]),
    styles: { fontSize: 9 }, headStyles: { fillColor: bleu }, columnStyles: { 1: { halign: "right" } },
  });

  // 3. Pénalités
  autoTable(pdf, {
    startY: suite(),
    head: [["Penalites de retard et incidences financieres (CCAP art. 48)", ""]],
    body: [
      ["Montant TTC des travaux executes", nb(calcul.montantTTC)],
      ["Taux journalier", t("1/" + calcul.diviseurPenalite)],
      ["Penalite par jour", nb(calcul.penaliteJour)],
      ["Jours de retard", t(calcul.joursRetard)],
      ["Penalite avant plafond", nb(calcul.penaliteBrute)],
      ["Plafond (" + calcul.plafondPourcent + " % du TTC)", calcul.plafondMontant === null ? "sans plafond" : nb(calcul.plafondMontant)],
      ["Penalite estimee" + (calcul.plafondAtteint ? " (plafond atteint)" : ""), nb(calcul.penaliteEstimee)],
      ["Frais supportes par l'entrepreneur" + (referenceFrais ? " (" + t(referenceFrais) + ")" : ""), nb(calcul.fraisEntrepreneur)],
      ...(noteFrais ? [["Note sur les frais", t(noteFrais)]] : []),
      ["Total des incidences financieres", nb(calcul.totalIncidences)],
    ],
    styles: { fontSize: 9 }, headStyles: { fillColor: bleu },
    columnStyles: { 0: { cellWidth: 75, fontStyle: "bold" }, 1: { halign: "right" } },
  });

  // 4. Historique du dossier d'exécution
  if (historique.length > 0) {
    autoTable(pdf, {
      startY: suite(),
      head: [["N° version", "Date", "Nature de la modification / Observation"]],
      body: historique.map((h) => [t(h.version || ""), fmtDateFr(h.date), t(h.observation || "")]),
      styles: { fontSize: 8 }, headStyles: { fillColor: bleu },
      columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 26 } },
    });
  }

  const nom = String(projet.nomProjet || projet.name || "projet").replace(/[^\w-]+/g, "_");
  pdf.save("delais_" + nom + ".pdf");
}
