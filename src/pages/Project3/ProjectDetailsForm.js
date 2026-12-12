import React, { useState } from 'react';

const parseDate = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
};
const addDays = (iso, n) => {
  const d = parseDate(iso);
  if (!d || !Number.isInteger(n)) return '';
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const fmtDate = (iso) => {
  const d = parseDate(iso);
  return d ? d.toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : '—';
};

const ProjectDetailsForm = ({ onSubmit, initialData }) => {
  const [formData, setFormData] = useState({
    id: '', name: '', description: '', entreprise: '', banque: '',
    dateDebut: '', delaiJours: '', ...initialData,
  });
  const [error, setError] = useState('');

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const delaiTxt = String(formData.delaiJours ?? '').trim();
  const delai = delaiTxt === '' ? NaN : Number(delaiTxt);
  const delaiValide = Number.isInteger(delai) && delai >= 0;
  const dateFin = delaiValide && formData.dateDebut ? addDays(formData.dateDebut, delai) : '';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!delaiValide) {
      setError("Le délai d'exécution doit être un nombre entier de jours (0 ou plus).");
      return;
    }
    setError('');
    onSubmit({ ...formData, delaiJours: delai, dateFin, delai: dateFin });
  };

  return (
    <form onSubmit={handleSubmit} className="project-details-form">
      <h2>Création de projet</h2>

      <div className="form-group">
        <label>ID du projet:</label>
        <input type="text" name="id" value={formData.id} onChange={handleChange} required />
      </div>

      <div className="form-group">
        <label>Nom du projet:</label>
        <input type="text" name="name" value={formData.name} onChange={handleChange} required />
      </div>

      <div className="form-group">
        <label>Description du projet:</label>
        <input type="text" name="description" value={formData.description} onChange={handleChange} required />
      </div>

      <div className="form-group">
        <label>Nom de l'entreprise:</label>
        <input type="text" name="entreprise" value={formData.entreprise} onChange={handleChange} required />
      </div>

      <div className="form-group">
        <label>Maître d'ouvrage (MO):</label>
        <input type="text" name="banque" value={formData.banque} onChange={handleChange} required />
      </div>

      <div className="form-group">
        <label>Date de début du projet:</label>
        <input type="date" name="dateDebut" value={formData.dateDebut} onChange={handleChange} required />
      </div>

      <div className="form-group">
        <label>Date de fin (calculée : début + délai):</label>
        <input type="text" value={fmtDate(dateFin)} readOnly />
      </div>

      <div className="form-group">
        <label>Délai d'exécution (jours):</label>
        <input
          type="number"
          name="delaiJours"
          min="0"
          step="1"
          value={formData.delaiJours}
          onChange={handleChange}
          required
        />
      </div>

      {error && <p style={{ color: '#b00020' }}>{error}</p>}

      <button type="submit" className="next-btn">
        Suivant
      </button>
    </form>
  );
};

export default ProjectDetailsForm;
