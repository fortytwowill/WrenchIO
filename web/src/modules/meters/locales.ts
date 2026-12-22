const en = {
  nav: "Meters",
  title: "Meters",
  newMeter: "New meter",
  editMeter: "Edit meter",
  noMeters: "No meters yet.",
  fields: {
    name: "Name",
    unit: "Unit",
    updateFrequency: "Reading frequency (days)",
    meterCategory: "Category",
    asset: "Asset",
    location: "Location",
    users: "Users",
    value: "Reading value",
    lastReading: "Last reading",
    createdAt: "Recorded on",
    recordedBy: "Recorded by",
  },
  readings: { title: "Readings", add: "Add reading", empty: "No readings yet.", delete: "Delete reading" },
};

const fr: typeof en = {
  nav: "Compteurs",
  title: "Compteurs",
  newMeter: "Nouveau compteur",
  editMeter: "Modifier le compteur",
  noMeters: "Aucun compteur pour l'instant.",
  fields: {
    name: "Nom",
    unit: "Unité",
    updateFrequency: "Fréquence de relevé (jours)",
    meterCategory: "Catégorie",
    asset: "Actif",
    location: "Emplacement",
    users: "Utilisateurs",
    value: "Valeur relevée",
    lastReading: "Dernier relevé",
    createdAt: "Relevé le",
    recordedBy: "Relevé par",
  },
  readings: { title: "Relevés", add: "Ajouter un relevé", empty: "Aucun relevé pour l'instant.", delete: "Supprimer le relevé" },
};

export default { en, fr };
