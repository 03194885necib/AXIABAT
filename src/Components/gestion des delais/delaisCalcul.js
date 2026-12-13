// Calcul des délais contractuels (modèle « CALCUL DES DELAIS .xls »).
// Fonctions pures : aucune dépendance, dates en ISO AAAA-MM-JJ, calcul en UTC.

export const CATEGORIES = {
  suspension: "Suspension de travaux",
  intemperies: "Temps pluvieux / terrain impraticable",
  autre: "Autre cause",
};
export const STATUTS = { accepte: "Accepté", en_attente: "En attente", refuse: "Refusé" };
export const DIVISEUR_PENALITE_DEFAUT = 2000; // CCAP 48-1 : 1/2000 par jour de retard
export const PLAFOND_PENALITE_DEFAUT = 5; // CCAP 48-3 : plafond 5 % du montant TTC
const ORDRE = ["suspension", "intemperies", "autre"]; // priorité d'affectation des jours en chevauchement
const MS = 86400000;

export const parseIso = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
  if (!m) return null;
  const n = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Number.isFinite(n) ? Math.round(n / MS) : null;
};
export const isoFromDay = (n) => new Date(n * MS).toISOString().slice(0, 10);
export const addDaysIso = (iso, k) => {
  const n = parseIso(iso);
  return n === null || !Number.isFinite(k) ? "" : isoFromDay(n + k);
};
export const fmtDateFr = (iso) => {
  const n = parseIso(iso);
  if (n === null) return "—";
  const [y, m, d] = isoFromDay(n).split("-");
  return d + "/" + m + "/" + y;
};

// Imputabilité par défaut : « Autre cause » = imputable à l'entreprise ; suspension et intempéries = non.
// Anciens arrêts sans catégorie : non imputables (ils continuent d'être comptés comme avant).
export const imputableParDefaut = (categorie) => categorie === "autre";

// Valeurs par défaut des arrêts existants (anciens arrêts : catégorie « autre »)
export const normaliserArret = (a = {}) => ({
  ...a,
  categorie: CATEGORIES[a.categorie] ? a.categorie : "autre",
  os: a.os || "",
  dateDebut: a.dateDebut || "",
  dateFin: a.dateFin || "",
  motif: a.motif || "",
  imputableEntreprise: typeof a.imputableEntreprise === "boolean" ? a.imputableEntreprise : (CATEGORIES[a.categorie] ? imputableParDefaut(a.categorie) : false),
  statut: STATUTS[a.statut] ? a.statut : "accepte",
});

// Suspension : [arrêt ; reprise[ (le jour de reprise n'est pas compté, comme H-G dans le modèle).
// Autres causes : [début ; fin] inclus (H-G+1 dans le modèle).
// Suspension sans date de reprise : en cours, comptée jusqu'à la veille de « aujourdhui ».
const bornes = (a, aujourdhui) => {
  const d = parseIso(a.dateDebut);
  if (d === null) return null;
  const suspension = a.categorie === "suspension";
  let f = parseIso(a.dateFin);
  if (f === null) {
    if (!suspension) return null;
    f = parseIso(aujourdhui);
    if (f === null) return null;
  }
  const dernier = suspension ? f - 1 : f;
  return dernier >= d ? [d, dernier] : null;
};

export const validerArret = (a, aujourdhui) => {
  const x = normaliserArret(a);
  const d = parseIso(x.dateDebut);
  const f = parseIso(x.dateFin);
  if (d === null) return "Date de début requise.";
  if (f === null && x.categorie !== "suspension") return "Date de fin requise.";
  if (f !== null && f < d) return "La date de fin doit être postérieure ou égale à la date de début.";
  const b = bornes(x, aujourdhui);
  if (b && b[1] - b[0] + 1 > 3650) return "Durée supérieure à 10 ans : vérifiez les dates.";
  return "";
};

export const joursArret = (a, aujourdhui) => {
  const b = bornes(normaliserArret(a), aujourdhui);
  return b ? b[1] - b[0] + 1 : 0;
};
// Un arrêt prolonge le délai s'il est accepté et non imputable à l'entreprise.
export const estRetenu = (a) => {
  const x = normaliserArret(a);
  return x.statut === "accepte" && !x.imputableEntreprise;
};

const nombrePositif = (v) => {
  const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const arrondi2 = (n) => Math.round(n * 100) / 100;

export function calculerDelais({
  dateDebut, delaiJours, arrets = [], dateAchevementReelle = "", aujourdhui = "",
  montantTTC = 0, diviseurPenalite = DIVISEUR_PENALITE_DEFAUT, plafondPourcent = PLAFOND_PENALITE_DEFAUT, fraisEntrepreneur = 0,
}) {
  const debut = parseIso(dateDebut);
  const delai = Number(delaiJours);
  const delaiValide = Number.isInteger(delai) && delai >= 0;
  const aujd = parseIso(aujourdhui);
  const reelle = parseIso(dateAchevementReelle);

  const norm = arrets.map(normaliserArret);
  const invalides = norm.filter((a) => validerArret(a, aujourdhui) !== "");
  const valides = norm.filter((a) => validerArret(a, aujourdhui) === "");

  // Méthode du modèle Excel (K18 = I18 - (I28+I29+I30+I31)) : un arrêt retenu hors suspension qui chevauche,
  // même partiellement, une suspension retenue est déduit EN ENTIER des jours de la suspension.
  const intervalle = (x) => bornes(x, aujourdhui);
  const retenus = valides.filter((x) => estRetenu(x) && intervalle(x) !== null);
  const suspensions = retenus.filter((x) => x.categorie === "suspension");
  const autres = retenus.filter((x) => x.categorie !== "suspension");
  const chevauche = (x) => {
    const i = intervalle(x);
    return suspensions.some((sp) => { const c = intervalle(sp); return i[0] <= c[1] && c[0] <= i[1]; });
  };
  const suspensionBrute = suspensions.reduce((t, x) => t + joursArret(x, aujourdhui), 0);
  const joursChevauches = autres.filter(chevauche).reduce((t, x) => t + joursArret(x, aujourdhui), 0);
  const parCategorie = { suspension: Math.max(0, suspensionBrute - joursChevauches), intemperies: 0, autre: 0 };
  autres.forEach((x) => { parCategorie[x.categorie] += joursArret(x, aujourdhui); });
  const joursRetenus = parCategorie.suspension + parCategorie.intemperies + parCategorie.autre;
  const joursBruts = valides.reduce((t, a) => t + joursArret(a, aujourdhui), 0);

  const finInitiale = debut !== null && delaiValide ? debut + delai : null;
  const finActualisee = finInitiale !== null ? finInitiale + joursRetenus : null;

  // Modèle Excel (I8) : jours écoulés = aujourd'hui - début + 1 - total des arrêts retenus.
  let joursEcoules = 0;
  if (debut !== null && aujd !== null && aujd >= debut) {
    joursEcoules = Math.max(0, aujd - debut + 1 - joursRetenus);
  }

  const ref = reelle !== null ? reelle : aujd;
  const joursRetard = ref !== null && finActualisee !== null ? Math.max(0, ref - finActualisee) : 0;
  const joursAvance = reelle !== null && finActualisee !== null ? Math.max(0, finActualisee - reelle) : 0;

  // CCAP 48-1 / 48-3 : base = montant TTC des travaux réellement exécutés ; plafond en % (0 = sans plafond).
  const ttc = nombrePositif(montantTTC);
  const div = nombrePositif(diviseurPenalite) || DIVISEUR_PENALITE_DEFAUT;
  const pp = String(plafondPourcent ?? "").trim() === "" ? PLAFOND_PENALITE_DEFAUT : Number(String(plafondPourcent).replace(",", "."));
  const plafondPct = Number.isFinite(pp) && pp >= 0 ? pp : PLAFOND_PENALITE_DEFAUT;
  const penaliteJour = arrondi2(ttc / div);
  const penaliteBrute = arrondi2(joursRetard * (ttc / div));
  const plafondMontant = plafondPct > 0 ? arrondi2((ttc * plafondPct) / 100) : null;
  const penaliteEstimee = plafondMontant !== null ? Math.min(penaliteBrute, plafondMontant) : penaliteBrute;
  // CCAP 48-2 : frais des moyens de l'Ingénieur, à la charge de l'entrepreneur (hors plafond de 48-3).
  const frais = nombrePositif(fraisEntrepreneur);

  return {
    finInitiale: finInitiale !== null ? isoFromDay(finInitiale) : "",
    finActualisee: finActualisee !== null ? isoFromDay(finActualisee) : "",
    joursRetenus, joursBruts,
    joursChevauches,
    parCategorie, arretsInvalides: invalides.length,
    joursEcoules,
    avancementDelai: delaiValide && delai > 0 ? joursEcoules / delai : 0,
    joursRestants: delaiValide ? delai - joursEcoules : 0,
    situationAu: reelle !== null ? "achevement" : "aujourdhui",
    joursRetard, joursAvance,
    montantTTC: ttc, diviseurPenalite: div, plafondPourcent: plafondPct,
    penaliteJour, penaliteBrute, plafondMontant,
    plafondAtteint: plafondMontant !== null && penaliteBrute > plafondMontant,
    penaliteEstimee,
    fraisEntrepreneur: frais, totalIncidences: arrondi2(penaliteEstimee + frais),
  };
}
