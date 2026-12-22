const en = {
  nav: "Locations",
  title: "Locations",
  newLocation: "New location",
  editLocation: "Edit location",
  newWorkOrder: "New work order",
  noLocations: "No locations yet",
  noAssets: "No assets at this location",
  noChildren: "No sub-locations",
  noWorkOrders: "No work orders at this location",
  tabs: { details: "Details", assets: "Assets", workOrders: "Work orders", children: "Sub-locations" },
  fields: {
    name: "Name", customId: "Number", address: "Address", parentLocation: "Parent location",
    workers: "Workers", teams: "Teams", vendors: "Vendors", latitude: "Latitude", longitude: "Longitude",
  },
  priority: { NONE: "No priority", LOW: "Low", MEDIUM: "Medium", HIGH: "High" },
  woStatus: { OPEN: "Open", IN_PROGRESS: "In progress", ON_HOLD: "On hold", COMPLETE: "Complete" },
};

const fr: typeof en = {
  nav: "Emplacements",
  title: "Emplacements",
  newLocation: "Nouvel emplacement",
  editLocation: "Modifier l'emplacement",
  newWorkOrder: "Nouveau bon de travail",
  noLocations: "Aucun emplacement",
  noAssets: "Aucun actif à cet emplacement",
  noChildren: "Aucun sous-emplacement",
  noWorkOrders: "Aucun bon de travail à cet emplacement",
  tabs: { details: "Détails", assets: "Actifs", workOrders: "Bons de travail", children: "Sous-emplacements" },
  fields: {
    name: "Nom", customId: "Numéro", address: "Adresse", parentLocation: "Emplacement parent",
    workers: "Intervenants", teams: "Équipes", vendors: "Fournisseurs", latitude: "Latitude", longitude: "Longitude",
  },
  priority: { NONE: "Sans priorité", LOW: "Faible", MEDIUM: "Moyenne", HIGH: "Haute" },
  woStatus: { OPEN: "Ouvert", IN_PROGRESS: "En cours", ON_HOLD: "En attente", COMPLETE: "Terminé" },
};

export default { en, fr };
