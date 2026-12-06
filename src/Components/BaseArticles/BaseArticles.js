import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { db } from "../../firebase";
import {
  collection, getDocs, addDoc, updateDoc,
  deleteDoc, doc, serverTimestamp, query, orderBy, runTransaction } from "firebase/firestore";
import { useAuth } from "../../context/AuthContext";
import {
  getArticleCatalogDatabaseState,
  importArticleCatalog,
} from "../../utils/articleCatalogImport";
import BackToHome from "../shared/BackToHome";

const C = {
  primary: "#1e3a5f", accent: "#f59e0b", success: "#10b981",
  danger: "#ef4444", text: "#1e293b", muted: "#64748b",
  border: "#e2e8f0", bg: "#f8fafc", white: "#ffffff",
};

const UNITES = ["U", "ml", "m2", "m3", "Ens", "T", "kg", "forfait", "autre"];
const EMPTY_ARTICLE_FORM = {
  numero: "",
  designation: "",
  unite: "U",
  prixUnitaire: "",
  categorie: "",
  description: "",
  actif: true,
};

const normalizeArticleValue = (value) =>
  String(value || "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR");

const getNextArticleCode = (articles) => {
  const usedCodes = new Set(
    articles.map((article) => String(article.numero || "").trim()).filter(Boolean)
  );
  let index = 1;
  let code = "";
  do {
    code = `ART-${String(index).padStart(3, "0")}`;
    index += 1;
  } while (usedCodes.has(code));
  return code;
};

const addArticleSeq = async (db, data) => {
  const counterRef = doc(db, "counters", "articles");
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const next = (snap.exists() ? snap.data().last : 0) + 1;
    const suffix = String(next).padStart(3, "0");
    const articleRef = doc(db, "articles", `catalog-art-${suffix}`);
    const existing = await tx.get(articleRef);
    if (existing.exists()) {
      throw new Error(`catalog-art-${suffix} existe déjà : compteur à corriger`);
    }
    tx.set(articleRef, { ...data, numero: `ART-${suffix}` });
    tx.set(counterRef, { last: next });
    return { id: articleRef.id, numero: `ART-${suffix}` };
  });
};

export default function BaseArticles() {
  const navigate = useNavigate();
  const { userProfile, currentUser } = useAuth();
  const canManageArticles = userProfile?.role === "admin";

  const [vue, setVue] = useState("liste"); // "liste" | "nouveau" | "modifier"
  const [categories, setCategories] = useState([]);
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState("all");
  const [articleEdit, setArticleEdit] = useState(null);

  const [formArticle, setFormArticle] = useState(EMPTY_ARTICLE_FORM);

  const [formCategorie, setFormCategorie] = useState({ designation: "" });
  const [showCatForm, setShowCatForm] = useState(false);
  const [activeTab, setActiveTab] = useState("articles"); // "articles" | "categories"
  const [importingCatalog, setImportingCatalog] = useState(false);
  const [importReport, setImportReport] = useState(null);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Charger catégories et articles
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [catSnap, artSnap] = await Promise.all([
        getDocs(query(collection(db, "categories"), orderBy("designation"))),
        // Some legacy articles do not have `numero`; ordering in Firestore
        // would silently exclude those documents from the result set.
        getDocs(collection(db, "articles")),
      ]);
      setCategories(catSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setArticles(
        artSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) =>
            String(a.numero || "").localeCompare(String(b.numero || ""), "fr", {
              numeric: true,
            }) || String(a.designation || "").localeCompare(String(b.designation || ""), "fr")
          )
      );
    } catch (err) {
      console.error(err);
      showToast("Erreur lors du chargement.", "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Filtrer articles
  const articlesFiltres = articles.filter((a) => {
    const categoryName = categories.find((c) => c.id === a.categorie)?.designation || "";
    const searchValue = search.toLowerCase();
    const matchSearch =
      a.designation?.toLowerCase().includes(searchValue) ||
      a.numero?.toLowerCase().includes(searchValue) ||
      a.unite?.toLowerCase().includes(searchValue) ||
      categoryName.toLowerCase().includes(searchValue);
    const matchCat = filterCat === "all" || a.categorie === filterCat;
    return matchSearch && matchCat;
  });

  // Sauvegarder article
  const handleSaveArticle = async (e) => {
    e.preventDefault();
    if (!canManageArticles) {
      showToast("Seuls les administrateurs peuvent gérer les articles.", "error");
      return;
    }
    if (!formArticle.designation.trim()) {
      showToast("La désignation est requise.", "error"); return;
    }
    if (!formArticle.unite.trim()) {
      showToast("L'unité est obligatoire.", "error"); return;
    }
    if (!formArticle.categorie) {
      showToast("Veuillez sélectionner une catégorie.", "error"); return;
    }
    const numero = formArticle.numero.trim();
    if (!numero) {
      showToast("Le code article est obligatoire.", "error"); return;
    }
    const prix = formArticle.prixUnitaire === "" || formArticle.prixUnitaire === null
      ? null
      : Number(formArticle.prixUnitaire);
    if (prix !== null && (!Number.isFinite(prix) || prix < 0)) {
      showToast("Le prix unitaire doit être numérique ou vide.", "error");
      return;
    }
    const duplicateArticle = articles.find((article) =>
      article.id !== articleEdit?.id &&
      normalizeArticleValue(article.designation) === normalizeArticleValue(formArticle.designation) &&
      normalizeArticleValue(article.unite) === normalizeArticleValue(formArticle.unite) &&
      article.categorie === formArticle.categorie
    );
    if (duplicateArticle) {
      showToast("Cet article existe déjà dans la base de données.", "error");
      return;
    }
    const duplicateCode = articles.find((article) =>
      article.id !== articleEdit?.id &&
      String(article.numero || "").trim().toLowerCase() === numero.toLowerCase()
    );
    if (duplicateCode) {
      showToast("Ce code article existe déjà dans la base de données.", "error");
      return;
    }
    setSaving(true);
    try {
      const data = {
        numero,
        designation: formArticle.designation.trim(),
        unite: formArticle.unite.trim(),
        prixUnitaire: prix,
        categorie: formArticle.categorie,
        description: formArticle.description.trim(),
        actif: formArticle.actif !== false,
        updatedAt: serverTimestamp(),
      };
      if (articleEdit) {
        await updateDoc(doc(db, "articles", articleEdit.id), data);
        showToast("Article modifié avec succès.");
      } else {
        await addDoc(collection(db, "articles"), {
          ...data,
          createdBy: currentUser?.uid || "",
          createdAt: serverTimestamp(),
        });
        showToast("Article ajouté avec succès.");
      }
      await fetchData();
      setVue("liste");
      setArticleEdit(null);
      setFormArticle({ ...EMPTY_ARTICLE_FORM });
    } catch (err) {
      console.error(err);
      showToast("Erreur lors de l'enregistrement.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Désactiver ou réactiver un article sans supprimer son historique
  const handleToggleArticle = async (article) => {
    if (!canManageArticles) {
      showToast("Seuls les administrateurs peuvent gérer les articles.", "error");
      return;
    }
    const nextActif = article.actif === false;
    const action = nextActif ? "réactiver" : "désactiver";
    if (!window.confirm(`${nextActif ? "Réactiver" : "Désactiver"} l'article "${article.designation}" ?`)) return;
    try {
      await updateDoc(doc(db, "articles", article.id), {
        actif: nextActif,
        updatedAt: serverTimestamp(),
      });
      setArticles((prev) => prev.map((item) =>
        item.id === article.id ? { ...item, actif: nextActif } : item
      ));
      showToast(`Article ${action === "réactiver" ? "réactivé" : "désactivé"} avec succès.`);
    } catch (err) {
      console.error(err);
      showToast("Erreur lors de la mise à jour du statut.", "error");
    }
  };

  // Modifier article
  const handleEditArticle = (article) => {
    setArticleEdit(article);
    setFormArticle({
      numero: article.numero || getNextArticleCode(articles.filter((item) => item.id !== article.id)),
      designation: article.designation || "",
      unite: article.unite || "U",
      prixUnitaire: article.prixUnitaire ?? "",
      categorie: article.categorie || "",
      description: article.description || "",
      actif: article.actif !== false,
    });
    setVue("modifier");
  };

  // Sauvegarder catégorie
  const handleSaveCategorie = async (e) => {
    e.preventDefault();
    if (!canManageArticles) {
      showToast("Seuls les administrateurs peuvent gérer les catégories.", "error");
      return;
    }
    if (!formCategorie.designation.trim()) {
      showToast("La désignation est requise.", "error"); return;
    }
    try {
      await addDoc(collection(db, "categories"), {
        designation: formCategorie.designation,
        createdAt: serverTimestamp(),
      });
      showToast("Catégorie créée avec succès.");
      setFormCategorie({ designation: "" });
      setShowCatForm(false);
      await fetchData();
    } catch (err) {
      showToast("Erreur lors de la création.", "error");
    }
  };

  const handleImportCatalog = async () => {
    setImportingCatalog(true);
    setImportReport(null);
    try {
      const databaseState = await getArticleCatalogDatabaseState();
      const confirmed = window.confirm(
        `La base contient actuellement ${databaseState.articleCount} article(s) et ${databaseState.categoryCount} catégorie(s).\n\nImporter les 160 articles BTP du catalogue Excel ? Les éléments déjà présents seront conservés.`
      );
      if (!confirmed) return;

      const report = await importArticleCatalog({ currentUser });
      setImportReport(report);
      await fetchData();
      setActiveTab("articles");
      showToast(`${report.newArticles} nouvel article(s) importé(s).`);
    } catch (err) {
      console.error("Erreur lors de l'import du catalogue BTP :", err);
      setImportReport({
        error: "L'import n'a pas pu être terminé. Aucune donnée partiellement préparée n'a été supprimée.",
      });
      showToast("Erreur lors de l'import du catalogue.", "error");
    } finally {
      setImportingCatalog(false);
    }
  };

  // Supprimer catégorie
  const handleDeleteCategorie = async (id, nom) => {
    if (!canManageArticles) {
      showToast("Seuls les administrateurs peuvent gérer les catégories.", "error");
      return;
    }
    const articlesLies = articles.filter((a) => a.categorie === id);
    if (articlesLies.length > 0) {
      showToast(`Impossible — ${articlesLies.length} article(s) liés à cette catégorie.`, "error");
      return;
    }
    if (!window.confirm(`Supprimer la catégorie "${nom}" ?`)) return;
    try {
      await deleteDoc(doc(db, "categories", id));
      setCategories((prev) => prev.filter((c) => c.id !== id));
      showToast("Catégorie supprimée.");
    } catch (err) {
      showToast("Erreur lors de la suppression.", "error");
    }
  };

  const getCatNom = (id) => categories.find((c) => c.id === id)?.designation || "—";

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
            <span>Base de Données Articles</span>
          </div>
          <h1 style={s.title}>🗂️ Base de Données Articles</h1>
          <p style={s.subtitle}>
            {articles.length} article(s) · {categories.length} catégorie(s) —{" "}
            {userProfile?.displayName || currentUser?.email}
          </p>
        </div>
        <div style={s.headerActions}>
          <button style={s.btnSecondary} onClick={() => navigate("/FirstPage")}>← Accueil</button>
          {canManageArticles && (
            <button
              style={s.btnSecondary}
              onClick={handleImportCatalog}
              disabled={importingCatalog}
              title="Importer le catalogue LES_ARTICLES.xlsx sans créer de doublons"
            >
              {importingCatalog ? "Import en cours..." : "⬆ Importer le catalogue BTP"}
            </button>
          )}
          {canManageArticles && vue === "liste" && activeTab === "articles" && (
            <button style={s.btnPrimary} onClick={() => {
              setArticleEdit(null);
              setFormArticle({
                ...EMPTY_ARTICLE_FORM,
                numero: getNextArticleCode(articles),
              });
              setVue("nouveau");
            }}>
              + Ajouter un article
            </button>
          )}
          {canManageArticles && vue === "liste" && activeTab === "categories" && (
            <button style={s.btnPrimary} onClick={() => setShowCatForm(true)}>
              + Nouvelle catégorie
            </button>
          )}
          {(vue === "nouveau" || vue === "modifier") && (
            <button style={s.btnSecondary} onClick={() => { setVue("liste"); setArticleEdit(null); }}>
              ← Retour
            </button>
          )}
        </div>
      </div>

      {importReport && (
        <div style={s.importReport} role={importReport.error ? "alert" : "status"}>
          {importReport.error ? (
            <strong>{importReport.error}</strong>
          ) : (
            <>
              <strong style={s.importReportTitle}>IMPORT DU CATALOGUE BTP</strong>
              <div style={s.importReportGrid}>
                <span>Catégories détectées : <b>{importReport.detectedCategories}</b></span>
                <span>Articles détectés : <b>{importReport.detectedArticles}</b></span>
                <span>Déjà présents : <b>{importReport.existingArticles}</b></span>
                <span>Nouveaux articles : <b>{importReport.newArticles}</b></span>
                <span>Doublons ignorés : <b>{importReport.sourceDuplicates}</b></span>
                <span>Erreurs : <b>{importReport.errors}</b></span>
              </div>
              <p style={s.importSuccess}>Import terminé avec succès.</p>
              <details style={s.importDetails}>
                <summary>Afficher les détails techniques</summary>
                <div style={s.importDetailsGrid}>
                  <span>Lignes Excel : <b>{importReport.physicalRows}</b></span>
                  <span>Lignes de données : <b>{importReport.dataRows}</b></span>
                  <span>Articles avant import : <b>{importReport.beforeArticleCount}</b></span>
                  <span>Nouvelles catégories : <b>{importReport.createdCategories}</b></span>
                </div>
              </details>
              {importReport.skippedArticles.length > 0 && (
                <details style={s.importSkipped}>
                  <summary>Articles non importés ({importReport.skippedArticles.length})</summary>
                  <ul>
                    {importReport.skippedArticles.map((item) => (
                      <li key={`${item.line}-${item.designation}`}>
                        {item.designation} — {item.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>
      )}

      {/* VUE LISTE */}
      {vue === "liste" && (
        <div style={s.content}>

          {/* Statistiques */}
          <div style={s.statsRow}>
            <div style={s.statCard}>
              <div style={{ ...s.statValue, color: C.primary }}>{articles.length}</div>
              <div style={s.statLabel}>Total Articles</div>
            </div>
            <div style={s.statCard}>
              <div style={{ ...s.statValue, color: C.accent }}>{categories.length}</div>
              <div style={s.statLabel}>Catégories</div>
            </div>
            <div style={s.statCard}>
              <div style={{ ...s.statValue, color: C.success }}>
                {articles.filter((a) => a.prixUnitaire > 0).length}
              </div>
              <div style={s.statLabel}>Avec prix</div>
            </div>
            <div style={s.statCard}>
              <div style={{ ...s.statValue, color: C.muted }}>
                {articles.filter((a) => !a.prixUnitaire).length}
              </div>
              <div style={s.statLabel}>Sans prix</div>
            </div>
          </div>

          {/* Onglets */}
          <div style={s.tabs}>
            <button
              style={{ ...s.tab, ...(activeTab === "articles" ? s.tabActive : {}) }}
              onClick={() => setActiveTab("articles")}
            >
              📦 Articles ({articles.length})
            </button>
            <button
              style={{ ...s.tab, ...(activeTab === "categories" ? s.tabActive : {}) }}
              onClick={() => setActiveTab("categories")}
            >
              🗂️ Catégories ({categories.length})
            </button>
          </div>

          {/* ONGLET ARTICLES */}
          {activeTab === "articles" && (
            <div style={s.card}>
              {/* Filtres */}
              <div style={s.filters}>
                <input
                  type="text"
                  style={s.searchInput}
                  placeholder="Rechercher un article..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  style={s.select}
                  value={filterCat}
                  onChange={(e) => setFilterCat(e.target.value)}
                >
                  <option value="all">Toutes les catégories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.designation}</option>
                  ))}
                </select>
              </div>

              {loading ? (
                <div style={s.center}>Chargement...</div>
              ) : articlesFiltres.length === 0 ? (
                <div style={s.emptyState}>
                  <span style={s.emptyIcon}>📦</span>
                  <p style={s.emptyTitle}>Aucun article trouvé</p>
                  <p style={s.emptyText}>
                    {articles.length === 0
                      ? "Commencez par créer des catégories puis ajoutez vos articles."
                      : "Modifiez votre recherche ou filtre."}
                  </p>
                  {articles.length === 0 && (
                    <button style={s.btnPrimary} onClick={() => setActiveTab("categories")}>
                      Créer une catégorie d'abord
                    </button>
                  )}
                </div>
              ) : (
                <div style={s.tableWrapper}>
                  <table style={s.table}>
                    <thead>
                      <tr style={s.thead}>
                        <th style={s.th}>N°</th>
                        <th style={s.th}>Désignation</th>
                        <th style={s.th}>Catégorie</th>
                        <th style={s.th}>Unité</th>
                        <th style={s.th}>Prix Unitaire (DA)</th>
                        <th style={s.th}>Statut</th>
                        {canManageArticles && <th style={s.th}>Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {articlesFiltres.map((article) => (
                        <tr key={article.id} style={s.tr}>
                          <td style={s.td}>
                            <span style={s.numBadge}>{article.numero || "—"}</span>
                          </td>
                          <td style={{ ...s.td, fontWeight: 600 }}>
                            {article.designation}
                            {article.description && (
                              <div style={s.articleDesc}>{article.description}</div>
                            )}
                          </td>
                          <td style={s.td}>
                            <span style={s.catBadge}>{getCatNom(article.categorie)}</span>
                          </td>
                          <td style={s.td}>{article.unite}</td>
                          <td style={{ ...s.td, fontWeight: 700, color: C.primary }}>
                            {article.prixUnitaire !== null &&
                            article.prixUnitaire !== undefined &&
                            article.prixUnitaire !== ""
                              ? `${Number(article.prixUnitaire).toLocaleString("fr-DZ")} DA`
                              : <span style={{ color: C.muted }}>Non défini</span>
                            }
                          </td>
                          <td style={s.td}>
                            <span style={{
                              ...s.statusBadge,
                              ...(article.actif === false ? s.statusInactive : s.statusActive),
                            }}>
                              {article.actif === false ? "Inactif" : "Actif"}
                            </span>
                          </td>
                          {canManageArticles && (
                            <td style={s.td}>
                              <div style={s.actions}>
                                <button
                                  style={{ ...s.actionBtn, color: C.primary }}
                                  onClick={() => handleEditArticle(article)}
                                  title="Modifier"
                                >✏️</button>
                                <button
                                  style={{ ...s.actionBtn, color: article.actif === false ? C.success : C.danger }}
                                  onClick={() => handleToggleArticle(article)}
                                  title={article.actif === false ? "Réactiver" : "Désactiver"}
                                >{article.actif === false ? "▶" : "⏸"}</button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ONGLET CATEGORIES */}
          {activeTab === "categories" && (
            <div style={s.card}>
              {/* Formulaire nouvelle catégorie */}
              {showCatForm && (
                <div style={s.catForm}>
                  <h3 style={s.catFormTitle}>Nouvelle catégorie</h3>
                  <form onSubmit={handleSaveCategorie} noValidate>
                    <div style={s.catFormRow}>
                      <input
                        type="text"
                        style={{ ...s.input, flex: 1 }}
                        placeholder="Désignation de la catégorie..."
                        value={formCategorie.designation}
                        onChange={(e) => setFormCategorie({ designation: e.target.value })}
                        autoFocus
                      />
                      <button type="submit" style={s.btnPrimary}>Créer</button>
                      <button type="button" style={s.btnSecondary} onClick={() => setShowCatForm(false)}>Annuler</button>
                    </div>
                  </form>
                </div>
              )}

              {loading ? (
                <div style={s.center}>Chargement...</div>
              ) : categories.length === 0 ? (
                <div style={s.emptyState}>
                  <span style={s.emptyIcon}>🗂️</span>
                  <p style={s.emptyTitle}>Aucune catégorie</p>
                  <p style={s.emptyText}>Créez d'abord des catégories pour organiser vos articles.</p>
                  <button style={s.btnPrimary} onClick={() => setShowCatForm(true)}>
                    + Créer une catégorie
                  </button>
                </div>
              ) : (
                <div style={s.catGrid}>
                  {categories.map((cat) => {
                    const nbArticles = articles.filter((a) => a.categorie === cat.id).length;
                    return (
                      <div key={cat.id} style={s.catCard}>
                        <div style={s.catIcon}>🗂️</div>
                        <div style={s.catNom}>{cat.designation}</div>
                        <div style={s.catCount}>
                          <span style={s.catCountBadge}>{nbArticles} article(s)</span>
                        </div>
                        <div style={s.catActions}>
                          <button
                            style={s.catActionBtn}
                            onClick={() => {
                              setFilterCat(cat.id);
                              setActiveTab("articles");
                            }}
                          >
                            Voir les articles →
                          </button>
                          {canManageArticles && (
                            <button
                              style={{ ...s.actionBtn, color: C.danger }}
                              onClick={() => handleDeleteCategorie(cat.id, cat.designation)}
                              title="Supprimer"
                            >🗑</button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VUE FORMULAIRE ARTICLE (nouveau ou modifier) */}
      {(vue === "nouveau" || vue === "modifier") && (
        <div style={s.content}>
          <div style={s.card}>
            <h2 style={s.sectionTitle}>
              {vue === "nouveau" ? "➕ Ajouter un article" : `✏️ Modifier — ${articleEdit?.designation}`}
            </h2>

            <form onSubmit={handleSaveArticle} noValidate>
              <div style={s.grid2}>
                <div style={s.field}>
                  <label style={s.label}>Code article *</label>
                  <input
                    type="text"
                    style={s.input}
                    placeholder="ex: ART-161"
                    value={formArticle.numero}
                    onChange={(e) => setFormArticle({ ...formArticle, numero: e.target.value })}
                  />
                </div>
                <div style={s.field}>
                  <label style={s.label}>Catégorie *</label>
                  <select
                    style={s.input}
                    value={formArticle.categorie}
                    onChange={(e) => setFormArticle({ ...formArticle, categorie: e.target.value })}
                  >
                    <option value="">-- Choisir une catégorie --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.designation}</option>
                    ))}
                  </select>
                  <div style={s.fieldHint}>
                    Les catégories se gèrent depuis l’onglet « Catégories ».
                  </div>
                </div>
              </div>

              <div style={s.field}>
                <label style={s.label}>Désignation *</label>
                <input
                  type="text"
                  style={s.input}
                  placeholder="Description complète de l'article"
                  value={formArticle.designation}
                  onChange={(e) => setFormArticle({ ...formArticle, designation: e.target.value })}
                />
              </div>

              <div style={s.field}>
                <label style={s.label}>Description / Détails</label>
                <textarea
                  style={s.textarea}
                  rows={3}
                  placeholder="Détails techniques, spécifications..."
                  value={formArticle.description}
                  onChange={(e) => setFormArticle({ ...formArticle, description: e.target.value })}
                />
              </div>

              <div style={s.grid2}>
                <div style={s.field}>
                  <label style={s.label}>Unité *</label>
                  <input
                    list="unites-btp"
                    type="text"
                    style={s.input}
                    placeholder="Ex: m3 ou unité personnalisée"
                    value={formArticle.unite}
                    onChange={(e) => setFormArticle({ ...formArticle, unite: e.target.value })}
                  />
                  <datalist id="unites-btp">
                    {UNITES.map((u) => <option key={u} value={u} />)}
                  </datalist>
                </div>
                <div style={s.field}>
                  <label style={s.label}>Prix unitaire (DA)</label>
                  <input
                    type="number"
                    style={s.input}
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                    value={formArticle.prixUnitaire}
                    onChange={(e) => setFormArticle({ ...formArticle, prixUnitaire: e.target.value })}
                  />
                </div>
              </div>

              {/* Aperçu prix */}
              {formArticle.prixUnitaire !== "" &&
                formArticle.prixUnitaire !== null &&
                formArticle.prixUnitaire !== undefined && (
                <div style={s.prixApercu}>
                  💰 Prix unitaire :{" "}
                  <strong style={{ color: C.primary }}>
                    {Number(formArticle.prixUnitaire).toLocaleString("fr-DZ")} DA / {formArticle.unite}
                  </strong>
                </div>
              )}

              <label style={s.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={formArticle.actif !== false}
                  onChange={(e) => setFormArticle({ ...formArticle, actif: e.target.checked })}
                />
                <span>Actif — proposer cet article dans les projets</span>
              </label>

              <div style={s.formFooter}>
                <button
                  type="button"
                  style={s.btnSecondary}
                  onClick={() => { setVue("liste"); setArticleEdit(null); }}
                >
                  Annuler
                </button>
                <button type="submit" style={s.btnPrimary} disabled={saving}>
                  {saving ? "Enregistrement..." : vue === "nouveau" ? "💾 Créer l'article" : "💾 Modifier l'article"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </>
  );
}

const s = {
  page: { minHeight: "100vh", background: "#f8fafc", fontFamily: "'Inter', -apple-system, sans-serif" },
  header: { background: "#ffffff", borderBottom: "1px solid #e2e8f0", padding: "20px 32px", display: "flex", justifyContent: "space-between", alignItems: "center" },
  breadcrumb: { fontSize: 13, color: "#64748b", marginBottom: 6 },
  breadcrumbLink: { color: "#1e3a5f", cursor: "pointer", fontWeight: 600 },
  breadcrumbSep: { margin: "0 8px" },
  title: { fontSize: 22, fontWeight: 700, color: "#1e293b", margin: 0 },
  subtitle: { fontSize: 13, color: "#64748b", marginTop: 4 },
  headerActions: { display: "flex", gap: 12 },
  btnPrimary: { padding: "10px 20px", background: "#1e3a5f", color: "#fff", border: "none", borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" },
  btnSecondary: { padding: "10px 20px", background: "#fff", color: "#1e293b", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" },
  content: { padding: 32, maxWidth: 1200, margin: "0 auto" },
  statsRow: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 24 },
  statCard: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "20px 24px", textAlign: "center" },
  statValue: { fontSize: 32, fontWeight: 800, lineHeight: 1 },
  statLabel: { fontSize: 13, color: "#64748b", marginTop: 4 },
  tabs: { display: "flex", gap: 4, marginBottom: 20 },
  tab: { padding: "10px 24px", background: "transparent", border: "none", borderRadius: 8, fontSize: 14, fontWeight: 500, color: "#64748b", cursor: "pointer" },
  tabActive: { background: "#1e3a5f", color: "#fff", fontWeight: 600 },
  card: { background: "#fff", borderRadius: 12, padding: 28, boxShadow: "0 1px 8px rgba(0,0,0,0.06)", border: "1px solid #e2e8f0" },
  sectionTitle: { fontSize: 16, fontWeight: 700, color: "#1e293b", marginBottom: 24, marginTop: 0 },
  filters: { display: "flex", gap: 12, marginBottom: 20 },
  searchInput: { flex: 1, padding: "9px 14px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 14, outline: "none", background: "#fff" },
  select: { padding: "9px 14px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 14, background: "#fff", outline: "none" },
  tableWrapper: { overflowX: "auto", borderRadius: 8, border: "1px solid #e2e8f0" },
  table: { width: "100%", borderCollapse: "collapse" },
  thead: { background: "#f8fafc" },
  th: { padding: "10px 14px", textAlign: "left", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase", borderBottom: "1px solid #e2e8f0" },
  tr: { borderBottom: "1px solid #e2e8f0" },
  td: { padding: "12px 14px", fontSize: 14, color: "#1e293b", verticalAlign: "middle" },
  numBadge: { background: "#eff6ff", color: "#1e40af", padding: "3px 8px", borderRadius: 6, fontSize: 12, fontWeight: 700 },
  statusBadge: { padding: "3px 9px", borderRadius: 20, fontSize: 12, fontWeight: 700 },
  statusActive: { background: "#dcfce7", color: "#166534" },
  statusInactive: { background: "#fee2e2", color: "#991b1b" },
  articleDesc: { fontSize: 12, color: "#64748b", marginTop: 3 },
  catBadge: { background: "#f1f5f9", color: "#475569", padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 },
  actions: { display: "flex", gap: 8 },
  actionBtn: { background: "none", border: "none", cursor: "pointer", fontSize: 16, padding: 4, borderRadius: 6 },
  catForm: { background: "#f8fafc", borderRadius: 10, padding: 20, marginBottom: 20, border: "1px solid #e2e8f0" },
  catFormTitle: { fontSize: 15, fontWeight: 700, color: "#1e293b", marginBottom: 12, marginTop: 0 },
  catFormRow: { display: "flex", gap: 12, alignItems: "center" },
  catGrid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 },
  catCard: { border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 20, background: "#f8fafc" },
  catIcon: { fontSize: 32, marginBottom: 10 },
  catNom: { fontSize: 16, fontWeight: 700, color: "#1e293b", marginBottom: 8 },
  catCount: { marginBottom: 12 },
  catCountBadge: { background: "#dbeafe", color: "#1e40af", padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 },
  catActions: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  catActionBtn: { fontSize: 13, color: "#1e3a5f", fontWeight: 600, background: "none", border: "none", cursor: "pointer", padding: 0 },
  grid2: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 },
  field: { marginBottom: 16 },
  fieldHint: { color: "#64748b", fontSize: 11, marginTop: 5 },
  label: { display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 6 },
  input: { width: "100%", padding: "9px 12px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 14, outline: "none", boxSizing: "border-box", background: "#fff" },
  textarea: { width: "100%", padding: "9px 12px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 14, outline: "none", boxSizing: "border-box", background: "#fff", resize: "vertical", fontFamily: "inherit" },
  prixApercu: { background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: "10px 14px", fontSize: 14, color: "#1e293b", marginBottom: 16 },
  checkboxLabel: { display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#1e293b", margin: "4px 0 20px", cursor: "pointer" },
  formFooter: { display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 8 },
  emptyState: { textAlign: "center", padding: 60 },
  emptyIcon: { fontSize: 48, display: "block", marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontWeight: 700, color: "#1e293b", marginBottom: 8 },
  emptyText: { fontSize: 14, color: "#64748b", marginBottom: 20 },
  center: { textAlign: "center", padding: 40, color: "#64748b" },
  toast: { position: "fixed", bottom: 24, right: 24, color: "#fff", padding: "12px 20px", borderRadius: 10, fontSize: 14, fontWeight: 600, zIndex: 9999, boxShadow: "0 4px 20px rgba(0,0,0,0.2)" },
  importReport: { margin: "20px 32px 0", padding: "16px 20px", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, color: "#1e3a5f", fontSize: 13 },
  importReportTitle: { display: "block", letterSpacing: 0.5, marginBottom: 12 },
  importReportGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "8px 20px", marginTop: 12 },
  importSuccess: { margin: "14px 0 0", color: "#047857", fontWeight: 700 },
  importDetails: { marginTop: 10, color: "#475569" },
  importDetailsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "6px 20px", marginTop: 8, fontSize: 12 },
  importSkipped: { marginTop: 12, color: "#991b1b" },
};