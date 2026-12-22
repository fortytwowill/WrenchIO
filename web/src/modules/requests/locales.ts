const en = {
  nav: "Requests",
  title: "Requests",
  newRequest: "New request",
  allStatuses: "All statuses",
  status: { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected" },
  fields: {
    id: "ID", title: "Title", description: "Description", status: "Status", priority: "Priority",
    dueDate: "Due date", asset: "Asset", location: "Location", primaryUser: "Assigned to", team: "Team",
    category: "Category", files: "Files", contact: "Contact", createdAt: "Created",
    portal: "Sent through portal", reason: "Reason for rejection", workOrder: "Work order",
  },
  priority: { NONE: "None", LOW: "Low", MEDIUM: "Medium", HIGH: "High" },
  assetStatus: {
    OPERATIONAL: "Operational", MODERNIZATION: "Modernization", DOWN: "Down", STANDBY: "Standby",
    INSPECTION_SCHEDULED: "Inspection scheduled", COMMISSIONING: "Commissioning", EMERGENCY_SHUTDOWN: "Emergency shutdown",
  },
  actions: {
    approve: "Approve", reject: "Reject", edit: "Edit request", deleteRequest: "Delete request",
    copy: "Copy link", copied: "Link copied",
  },
  dialogs: {
    newTitle: "New request", editTitle: "Edit request", approveTitle: "Approve request",
    approveHint: "This creates a work order from the request.", assetStatus: "Asset status",
    rejectTitle: "Reject request", reason: "Reason for rejection",
  },
  messages: { confirmDelete: "Delete this request? This cannot be undone." },
  portal: {
    title: "Request portals", new: "New portal",
    portalTitle: "Title", welcome: "Welcome message", fields: "Form fields", show: "Show", required: "Required",
    choice: "Choice", anyone: "Anyone can pick", restrict: "Only this one",
    qr: "QR code", qrHelp: "Print it or show it at the site. People scan it to send a request.",
    edit: "Edit portal", delete: "Delete portal", confirmDelete: "Delete this portal? Its link stops working.",
    fieldType: {
      DESCRIPTION: "Description", CONTACT: "Contact", IMAGE: "Photo", FILES: "Files", LOCATION: "Location", ASSET: "Asset",
    },
  },
  public: {
    notFound: "This request form is not available.", send: "Send request", sent: "Thank you. Your request was sent.",
    addPhoto: "Add a photo", addFiles: "Add files", remove: "Remove", pickAsset: "Choose an asset",
    pickLocation: "Choose a location", fixedAsset: "Asset: {{name}}", fixedLocation: "Location: {{name}}",
    needPhoto: "Add a photo.", needFile: "Add a file.", failed: "The request could not be sent.",
  },
};

const fr: typeof en = {
  nav: "Demandes",
  title: "Demandes",
  newRequest: "Nouvelle demande",
  allStatuses: "Tous les statuts",
  status: { PENDING: "En attente", APPROVED: "Approuvée", REJECTED: "Refusée" },
  fields: {
    id: "ID", title: "Titre", description: "Description", status: "Statut", priority: "Priorité",
    dueDate: "Échéance", asset: "Équipement", location: "Emplacement", primaryUser: "Assigné à", team: "Équipe",
    category: "Catégorie", files: "Fichiers", contact: "Contact", createdAt: "Créée le",
    portal: "Envoyée par le portail", reason: "Motif du refus", workOrder: "Ordre de travail",
  },
  priority: { NONE: "Aucune", LOW: "Basse", MEDIUM: "Moyenne", HIGH: "Haute" },
  assetStatus: {
    OPERATIONAL: "En service", MODERNIZATION: "Modernisation", DOWN: "Hors service", STANDBY: "En veille",
    INSPECTION_SCHEDULED: "Inspection planifiée", COMMISSIONING: "Mise en service", EMERGENCY_SHUTDOWN: "Arrêt d'urgence",
  },
  actions: {
    approve: "Approuver", reject: "Refuser", edit: "Modifier la demande", deleteRequest: "Supprimer la demande",
    copy: "Copier le lien", copied: "Lien copié",
  },
  dialogs: {
    newTitle: "Nouvelle demande", editTitle: "Modifier la demande", approveTitle: "Approuver la demande",
    approveHint: "Cela crée un ordre de travail à partir de la demande.", assetStatus: "Statut de l'équipement",
    rejectTitle: "Refuser la demande", reason: "Motif du refus",
  },
  messages: { confirmDelete: "Supprimer cette demande ? Action irréversible." },
  portal: {
    title: "Portails de demande", new: "Nouveau portail",
    portalTitle: "Titre", welcome: "Message d'accueil", fields: "Champs du formulaire", show: "Afficher",
    required: "Obligatoire", choice: "Choix", anyone: "Au choix de la personne", restrict: "Uniquement celui-ci",
    qr: "Code QR",
    qrHelp: "Imprimez-le ou affichez-le sur place. Les personnes le scannent pour envoyer une demande.",
    edit: "Modifier le portail", delete: "Supprimer le portail",
    confirmDelete: "Supprimer ce portail ? Son lien cessera de fonctionner.",
    fieldType: {
      DESCRIPTION: "Description", CONTACT: "Contact", IMAGE: "Photo", FILES: "Fichiers", LOCATION: "Emplacement", ASSET: "Équipement",
    },
  },
  public: {
    notFound: "Ce formulaire de demande n'est pas disponible.", send: "Envoyer la demande",
    sent: "Merci. Votre demande a été envoyée.", addPhoto: "Ajouter une photo", addFiles: "Ajouter des fichiers",
    remove: "Retirer", pickAsset: "Choisir un équipement", pickLocation: "Choisir un emplacement",
    fixedAsset: "Équipement : {{name}}", fixedLocation: "Emplacement : {{name}}",
    needPhoto: "Ajoutez une photo.", needFile: "Ajoutez un fichier.", failed: "La demande n'a pas pu être envoyée.",
  },
};

export default { en, fr };
