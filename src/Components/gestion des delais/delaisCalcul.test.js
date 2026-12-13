import { calculerDelais, joursArret, normaliserArret, validerArret, addDaysIso } from "./delaisCalcul";

// Données du modèle « CALCUL DES DELAIS .xls » (feuille DELAIS)
const susp = { categorie: "suspension", os: "18/2025", dateDebut: "2025-03-07", dateFin: "2025-08-26" };
const pluie = [
  ["2024-12-05", "2024-12-30"], ["2025-01-11", "2025-01-14"], ["2025-01-28", "2025-01-31"],
  ["2025-02-01", "2025-02-16"], ["2025-02-25", "2025-02-28"], ["2025-03-01", "2025-03-12"],
  ["2025-04-05", "2025-04-21"], ["2025-04-27", "2025-04-29"], ["2025-05-07", "2025-05-09"],
  ["2025-09-23", "2025-09-23"], ["2025-11-09", "2025-11-10"], ["2025-11-22", "2025-11-23"],
  ["2025-11-27", "2025-11-30"], ["2025-12-04", "2025-12-07"], ["2025-12-16", "2025-12-16"],
  ["2025-12-18", "2025-12-24"], ["2025-12-28", "2025-12-31"], ["2026-01-07", "2026-01-11"],
  ["2026-01-17", "2026-01-31"],
].map(([dateDebut, dateFin]) => ({ categorie: "intemperies", dateDebut, dateFin }));
const base = { dateDebut: "2024-11-15", delaiJours: 270, aujourdhui: "2026-12-13" };

test("jours d'un arrêt, conventions du modèle", () => {
  expect(joursArret(susp)).toBe(172); // I18 = H19-G18
  expect(joursArret(pluie[0])).toBe(26); // I23 = H23-G23+1
});

test("fin initiale = début + délai (I13 du modèle)", () => {
  expect(calculerDelais({ ...base, arrets: [] }).finInitiale).toBe("2025-08-12");
});

test("total des jours bruts = 172 + 134", () => {
  expect(calculerDelais({ ...base, arrets: [susp, ...pluie] }).joursBruts).toBe(306);
});

test("méthode du modèle Excel : 271 jours, fin 10/05/2026, retard 9 jours", () => {
  const r = calculerDelais({ ...base, arrets: [susp, ...pluie], dateAchevementReelle: "2026-05-19" });
  expect(r.parCategorie.suspension).toBe(137); // K18
  expect(r.parCategorie.intemperies).toBe(134); // J52
  expect(r.joursChevauches).toBe(35); // I28+I29+I30+I31
  expect(r.joursRetenus).toBe(271); // J53
  expect(r.finActualisee).toBe("2026-05-10"); // J13
  expect(r.joursRetard).toBe(9); // I54
});

test("imputabilité par défaut selon la catégorie", () => {
  expect(normaliserArret({ categorie: "autre" }).imputableEntreprise).toBe(true);
  expect(normaliserArret({ categorie: "suspension" }).imputableEntreprise).toBe(false);
  expect(normaliserArret({ categorie: "intemperies" }).imputableEntreprise).toBe(false);
  expect(normaliserArret({ categorie: "autre", imputableEntreprise: false }).imputableEntreprise).toBe(false);
  const r = calculerDelais({ ...base, arrets: [{ categorie: "autre", dateDebut: "2025-01-01", dateFin: "2025-01-10" }] });
  expect(r.joursRetenus).toBe(0);
});

test("suspension d'un jour ou sans date de reprise ne plante pas", () => {
  const a = { ...base, aujourdhui: "" };
  expect(calculerDelais({ ...a, arrets: [{ categorie: "suspension", dateDebut: "2025-03-07", dateFin: "2025-03-07" }] }).joursRetenus).toBe(0);
  expect(calculerDelais({ ...a, arrets: [{ categorie: "suspension", dateDebut: "2025-03-07" }] }).joursRetenus).toBe(0);
});

test("CCAP 48-2 : frais de l'entrepreneur hors plafond, ajoutés aux incidences", () => {
  const r = calculerDelais({ ...base, arrets: [], dateAchevementReelle: "2026-01-20", montantTTC: 1000000, fraisEntrepreneur: "12 500,50" });
  expect(r.penaliteEstimee).toBe(50000);
  expect(r.fraisEntrepreneur).toBe(12500.5);
  expect(r.totalIncidences).toBe(62500.5);
});

test("arrêts non retenus : imputable, en attente, refusé", () => {
  const a = { ...pluie[0] };
  expect(calculerDelais({ ...base, arrets: [{ ...a, imputableEntreprise: true }] }).joursRetenus).toBe(0);
  expect(calculerDelais({ ...base, arrets: [{ ...a, statut: "en_attente" }] }).joursRetenus).toBe(0);
  expect(calculerDelais({ ...base, arrets: [{ ...a, statut: "refuse" }] }).joursRetenus).toBe(0);
  expect(calculerDelais({ ...base, arrets: [a] }).joursRetenus).toBe(26);
});

test("valeurs par défaut des anciens arrêts", () => {
  const n = normaliserArret({ dateDebut: "2025-01-01", dateFin: "2025-01-02", motif: "x" });
  expect(n.imputableEntreprise).toBe(false);
  expect(n.statut).toBe("accepte");
});

test("retard et pénalités : TTC / 2000 par jour", () => {
  const r = calculerDelais({ ...base, arrets: [], dateAchevementReelle: "2025-08-15", montantTTC: 1000000 });
  expect(r.joursRetard).toBe(3);
  expect(r.penaliteJour).toBe(500);
  expect(r.penaliteEstimee).toBe(1500);
});

test("pas de retard si achèvement avant la fin actualisée", () => {
  const r = calculerDelais({ ...base, arrets: [], dateAchevementReelle: "2025-08-01", montantTTC: 1000000 });
  expect(r.joursRetard).toBe(0);
  expect(r.joursAvance).toBe(11);
  expect(r.penaliteEstimee).toBe(0);
});

test("saisies invalides : pas de NaN", () => {
  const r = calculerDelais({ dateDebut: "", delaiJours: "abc", arrets: [{ dateDebut: "x" }], montantTTC: "n/a", diviseurPenalite: 0 });
  Object.values(r).forEach((v) => { if (typeof v === "number") expect(Number.isNaN(v)).toBe(false); });
  expect(r.arretsInvalides).toBe(1);
  expect(validerArret({ dateDebut: "2025-02-02", dateFin: "2025-02-01" })).not.toBe("");
});

test("suspension en cours : comptée jusqu'à la veille d'aujourd'hui", () => {
  const r = calculerDelais({ ...base, aujourdhui: "2025-03-10", arrets: [{ categorie: "suspension", dateDebut: "2025-03-07" }] });
  expect(r.joursRetenus).toBe(3);
});

test("CCAP 48-3 : pénalité plafonnée à 5 % du TTC (atteint après 100 jours)", () => {
  const r = calculerDelais({ ...base, arrets: [], dateAchevementReelle: "2026-01-20", montantTTC: 1000000 });
  expect(r.joursRetard).toBe(161);
  expect(r.penaliteBrute).toBe(80500);
  expect(r.plafondMontant).toBe(50000);
  expect(r.penaliteEstimee).toBe(50000);
  expect(r.plafondAtteint).toBe(true);
});

test("plafond à 0 : pas de plafond ; plafond vide : 5 % par défaut", () => {
  const a = { ...base, arrets: [], dateAchevementReelle: "2026-01-20", montantTTC: 1000000 };
  expect(calculerDelais({ ...a, plafondPourcent: 0 }).penaliteEstimee).toBe(80500);
  expect(calculerDelais({ ...a, plafondPourcent: "" }).penaliteEstimee).toBe(50000);
});
