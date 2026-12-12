import React, { useState } from 'react';
import { db } from "../../firebase"; 
import { collection, doc, writeBatch } from 'firebase/firestore';
import ProjectDetailsForm from './ProjectDetailsForm';
import ArticleSelection from './ArticleSelection';
import BackToHome from "../../Components/shared/BackToHome";

const ProjectForm = () => {
  const [step, setStep] = useState(1);
  const [project, setProject] = useState({ id: '', name: '', description: "", entreprise: '', banque: '', dateDebut: "", delaiJours: "", delai: "", dateFin: "" });
  const [selectedArticles, setSelectedArticles] = useState([]);
  const [projectArticles, setProjectArticles] = useState([]);

  // Passer à l'étape de sélection des articles
  const handleProjectSubmit = (projectData) => {
    setProject(projectData);
    setStep(2);
  };

  // Finaliser la création du projet
  const handleFinalSubmit = async () => {
    try {
      const toNum = (v) => {
        const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
        return String(v ?? '').trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
      };
      for (const a of projectArticles) {
        const q = toNum(a.quantiteArticle ?? a.quantite);
        const pr = toNum(a.prixArticle ?? a.prix);
        if (q === null || pr === null) {
          alert('Quantité ou prix unitaire manquant ou invalide pour : ' + (a.designation || a.id));
          return;
        }
      }

      const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
      const vus = new Set();
      const doublons = [];
      for (const a of projectArticles) {
        const cle = a.id ? 'id:' + a.id : 'des:' + norm(a.designation);
        if (vus.has(cle)) doublons.push(a.designation || a.id);
        vus.add(cle);
      }
      if (doublons.length > 0) {
        alert('Article en double dans le bordereau : ' + doublons.join(', ') + '\nSupprimez les doublons avant de valider.');
        return;
      }

      // Enregistrer le projet dans Firebase
      const batch = writeBatch(db);
      const clean = (o) => Object.fromEntries(
        Object.entries(o).map(([k, v]) => [k, v === undefined ? null : v])
      );
      const projectRef = doc(collection(db, 'projets'));
      batch.set(projectRef, clean({
        id: project.id,
        name: project.name,
        description:project.description,
        banque:project.banque,
        dateDebut:project.dateDebut,
        entreprise: project.entreprise ?? '',
        delaiJours: Number.isInteger(project.delaiJours) ? project.delaiJours : null,
        delai: project.dateFin,
        dateFin: project.dateFin,
        createdAt: new Date()
      }));

      // Enregistrer chaque articleProjet
      for (const article of projectArticles) {
        batch.set(doc(collection(db, 'articlesProjet')), clean({
          projectId: projectRef.id,
          articleId: article.id,
          designation: article.designation,
          prix: toNum(article.prixArticle ?? article.prix),
          quantite: toNum(article.quantiteArticle ?? article.quantite),
          unite: article.unite,
          valeurAjoutee: article.valeurAjoutee,
          metal: article.metal ?? null,
          createdAt: new Date()
        }));
      }

      await batch.commit(); // tout ou rien

      alert('Projet et articles enregistrés avec succès!');
      // Réinitialiser le formulaire
      setStep(1);
      setProject({ id: '', name: '', description: "", entreprise: '', banque: '', dateDebut: "", delaiJours: "", delai: "", dateFin: "" });
      setSelectedArticles([]);
      setProjectArticles([]);
    } catch (error) {
      console.error("Erreur lors de l'enregistrement: ", error);
      alert('Une erreur est survenue : ' + (error.code || error.message) + '\nAucune donnée n\'a été enregistrée.');
    }
  };

  return (
    <div>
      <BackToHome />
      <div className="project-form-container">
     
        {step === 1 && (
          <ProjectDetailsForm
            onSubmit={handleProjectSubmit}
            initialData={project}
          />
        )}

        {step === 2 && (
          <ArticleSelection
            project={project}
            selectedArticles={selectedArticles}
            setSelectedArticles={setSelectedArticles}
            projectArticles={projectArticles}
            setProjectArticles={setProjectArticles}
            onFinalSubmit={handleFinalSubmit}
            onBack={() => setStep(1)}
          />
        )}
      </div>
    </div>
  );
};

export default ProjectForm;