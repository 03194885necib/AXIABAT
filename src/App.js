import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";

// Auth pages (new)
import Login from "./pages/auth/Login";
import ForgotPassword from "./pages/auth/ForgotPassword";
import Unauthorized from "./pages/auth/Unauthorized";
import HomeLanding from "./pages/Home/Home";

import UserManagement from "./pages/admin/UserManagement";

import ProtectedRoute from "./Components/auth/ProtectedRoute";
import { ROLES } from "./context/AuthContext";

// Existing pages & components
import Template from "./pages/Template22";
import Home from "./pages/Home";
import About from "./pages/About";
import Allcharts from "./pages/Charts/Allcharts";
import Projects from "./pages/Project/Project";
import Articles from "./pages/Article/Article";
import Catégorie from "./pages/Catégories/Categorie";
import Test from "./pages/Project/test";
import AjouterProjet from "./pages/Project2/Project2";
import ProjectForm from "./pages/Project3/ProjectForm";
import SuiviDelais from "./Components/gestion des delais/SuiviDelaisCcap";
import GestionProjets from "./pages/Project3/GestionProjets";
import TestProjet from "./Components/FicheProjet/TestProjet";
import FirstPage from "./Components/FirstPage/FirstPage";
import FicheProjet from "./Components/FicheProjet/FicheProjet";
import ListeArticle from "./Components/FicheProjet/ListeArticle/ListeArticle";
import MesArticles from "./Components/Articles/Articles";
import BaseArticles from "./Components/BaseArticles/BaseArticles";
import JournalCHantier from "./Components/JournalChantier/JournalCHantier.js";
import Delais from "./Components/gestion des delais/GestionDelais.js";
import SuiviDelaisCcap from "./Components/gestion des delais/SuiviDelaisCcap.js";
import Decompte from "./Components/Décompte/Décompte.js";
import DecompteForm from "./Components/Décompte/DécompteForm.js";
import Rapport from "./Components/Rapport/Rapport.js";
import ImporterRapport from "./Components/Rapport/Importer/ImportProjectPage.js";
import DashboardDelai from "./Components/Dashboard/DashboardDelai.js";
import BudgetDashboard from "./Components/Dashboard/BudgetDashboard.js";
import GlobalDash from "./Components/Dashboard/GlobalDash/GlobalDash.js";
import DashDecompte from "./Components/Dashboard/Decomptes/DécompteDash.js";
import TabComp from "./Components/Dashboard/Decomptes/TableauComparatif/TabCom.js";
import DashDelais from "./Components/gestion des delais/DashboardDeadline.js";

function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/unauthorized" element={<Unauthorized />} />
      <Route
        path="/home"
        element={
          <ProtectedRoute>
            <HomeLanding />
          </ProtectedRoute>
        }
      />

      {/* Admin routes */}
      <Route
        path="/admin/users"
        element={
          <ProtectedRoute roles={[ROLES.ADMIN]}>
            <UserManagement />
          </ProtectedRoute>
        }
      />

      {/* Protected app routes */}
      <Route
        path="/FirstPage"
        element={
          <ProtectedRoute>
            <FirstPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/TestProjet"
        element={
          <ProtectedRoute>
            <TestProjet />
          </ProtectedRoute>
        }
      />
      <Route
        path="/FicheProjet"
        element={
          <ProtectedRoute>
            <FicheProjet />
          </ProtectedRoute>
        }
      />
      <Route
        path="/MesArticles"
        element={
          <ProtectedRoute>
            <MesArticles />
          </ProtectedRoute>
        }
      />
      <Route
        path="/BaseArticles"
        element={
          <ProtectedRoute>
            <BaseArticles />
          </ProtectedRoute>
        }
      />
      <Route
        path="/GlobalDash"
        element={
          <ProtectedRoute>
            <GlobalDash />
          </ProtectedRoute>
        }
      />
      <Route
        path="/DashDecompte"
        element={
          <ProtectedRoute>
            <DashDecompte />
          </ProtectedRoute>
        }
      />
      <Route
        path="/TabComp"
        element={
          <ProtectedRoute>
            <TabComp />
          </ProtectedRoute>
        }
      />
      <Route
        path="/DashDelais"
        element={
          <ProtectedRoute>
            <DashDelais />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ListeArticle"
        element={
          <ProtectedRoute>
            <ListeArticle />
          </ProtectedRoute>
        }
      />
      <Route
        path="/JournalCHantier"
        element={
          <ProtectedRoute>
            <JournalCHantier />
          </ProtectedRoute>
        }
      />
      <Route
        path="/JournalChantier"
        element={
          <ProtectedRoute>
            <JournalCHantier />
          </ProtectedRoute>
        }
      />
      <Route
        path="/Delais"
        element={
          <ProtectedRoute>
            <Delais />
          </ProtectedRoute>
        }
      />
      <Route
        path="/Délais"
        element={
          <ProtectedRoute>
            <Delais />
          </ProtectedRoute>
        }
      />
            {/* Nouveau module AXIABAT - Gestion des délais CCAP */}
      <Route
        path="/SuiviDelais"
        element={
          <ProtectedRoute>
            <SuiviDelaisCcap />
          </ProtectedRoute>
        }
      />
      <Route
        path="/Decompte"
        element={
          <ProtectedRoute>
            <Decompte />
          </ProtectedRoute>
        }
      />
      <Route
        path="/Décompte"
        element={
          <ProtectedRoute>
            <Decompte />
          </ProtectedRoute>
        }
      />
      <Route
        path="/GestionProjets"
        element={
          <ProtectedRoute>
            <GestionProjets />
          </ProtectedRoute>
        }
      />
      <Route
        path="/SuiviDelais"
        element={
          <ProtectedRoute>
            <SuiviDelais />
          </ProtectedRoute>
        }
      />
      <Route
        path="/Project3"
        element={
          <ProtectedRoute>
            <ProjectForm />
          </ProtectedRoute>
        }
      />
      <Route
        path="/DecompteForm"
        element={
          <ProtectedRoute>
            <DecompteForm />
          </ProtectedRoute>
        }
      />
      <Route
        path="/BudgetDashboard"
        element={
          <ProtectedRoute>
            <BudgetDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/DashboardDelai"
        element={
          <ProtectedRoute>
            <DashboardDelai />
          </ProtectedRoute>
        }
      />
      <Route
        path="/Rapport"
        element={
          <ProtectedRoute>
            <Rapport />
          </ProtectedRoute>
        }
      />
      <Route
        path="/UserManagement"
        element={
          <ProtectedRoute roles={[ROLES.ADMIN]}>
            <UserManagement />
          </ProtectedRoute>
        }
      />
      <Route
        path="/BaseDeDonnees"
        element={
          <ProtectedRoute>
            <BaseArticles />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ImporterRapport"
        element={
          <ProtectedRoute>
            <ImporterRapport />
          </ProtectedRoute>
        }
      />

      {/* Template layout with nested routes */}
      <Route
        path="/template"
        element={
          <ProtectedRoute>
            <Template />
          </ProtectedRoute>
        }
      >
        <Route path="home" element={<Home />} />
        <Route path="about" element={<About />} />
        <Route path="AllCharts" element={<Allcharts />} />
        <Route path="Projects" element={<Projects />} />
        <Route path="Article" element={<Articles />} />
        <Route path="Catégorie" element={<Catégorie />} />
        <Route path="Test" element={<Test />} />
        <Route path="AjouterProjet" element={<AjouterProjet />} />
        <Route path="ProjectForm" element={<ProjectForm />} />
        <Route path="GestionProjets" element={<GestionProjets />} />
      </Route>

      {/* 404 — redirect to login */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App;
