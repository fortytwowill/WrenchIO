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
  messages: { missing: "Fill in the required fields: {{fields}}.", confirmDelete: "Delete this request? This cannot be undone." },
  portal: {
    title: "Request portals", new: "New portal",
    portalTitle: "Title", welcome: "Welcome message", fields: "Form fields", show: "Show", required: "Required",
    choice: "Choice", anyone: "Anyone can pick", restrict: "Only this one",
    downloadQr: "Download", printQr: "Print", qr: "QR code", qrHelp: "Print it or show it at the site. People scan it to send a request.",
    edit: "Edit portal", delete: "Delete portal", confirmDelete: "Delete this portal? Its link stops working.",
    fieldType: {
      DESCRIPTION: "Description", CONTACT: "Contact", IMAGE: "Photo", FILES: "Files", LOCATION: "Location", ASSET: "Asset",
    },
  },
  public: {
    captchaFailed: "The anti-robot check failed. Try again.", notFound: "This request form is not available.", send: "Send request", sent: "Thank you. Your request was sent.",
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
  messages: { missing: "Remplissez les champs obligatoires : {{fields}}.", confirmDelete: "Supprimer cette demande? Action irréversible." },
  portal: {
    title: "Portails de demande", new: "Nouveau portail",
    portalTitle: "Titre", welcome: "Message d'accueil", fields: "Champs du formulaire", show: "Afficher",
    required: "Obligatoire", choice: "Choix", anyone: "Au choix de la personne", restrict: "Uniquement celui-ci",
    downloadQr: "Télécharger", printQr: "Imprimer", qr: "Code QR",
    qrHelp: "Imprimez-le ou affichez-le sur place. Les personnes le scannent pour envoyer une demande.",
    edit: "Modifier le portail", delete: "Supprimer le portail",
    confirmDelete: "Supprimer ce portail? Son lien cessera de fonctionner.",
    fieldType: {
      DESCRIPTION: "Description", CONTACT: "Contact", IMAGE: "Photo", FILES: "Fichiers", LOCATION: "Emplacement", ASSET: "Équipement",
    },
  },
  public: {
    captchaFailed: "La vérification anti-robot a échoué. Réessayez.", notFound: "Ce formulaire de demande n'est pas disponible.", send: "Envoyer la demande",
    sent: "Merci. Votre demande a été envoyée.", addPhoto: "Ajouter une photo", addFiles: "Ajouter des fichiers",
    remove: "Retirer", pickAsset: "Choisir un équipement", pickLocation: "Choisir un emplacement",
    fixedAsset: "Équipement : {{name}}", fixedLocation: "Emplacement : {{name}}",
    needPhoto: "Ajoutez une photo.", needFile: "Ajoutez un fichier.", failed: "La demande n'a pas pu être envoyée.",
  },
};

const es: typeof en = {
  nav: "Solicitudes",
  title: "Solicitudes",
  newRequest: "Nueva solicitud",
  allStatuses: "Todos los estados",
  status: { PENDING: "Pendiente", APPROVED: "Aprobada", REJECTED: "Rechazada" },
  fields: {
    id: "ID", title: "Título", description: "Descripción", status: "Estado", priority: "Prioridad",
    dueDate: "Fecha límite", asset: "Activo", location: "Ubicación", primaryUser: "Asignado a", team: "Equipo",
    category: "Categoría", files: "Archivos", contact: "Contacto", createdAt: "Creada",
    portal: "Enviada por el portal", reason: "Motivo del rechazo", workOrder: "Orden de trabajo",
  },
  priority: { NONE: "Ninguna", LOW: "Baja", MEDIUM: "Media", HIGH: "Alta" },
  assetStatus: {
    OPERATIONAL: "Operativo", MODERNIZATION: "En modernización", DOWN: "Fuera de servicio", STANDBY: "En espera",
    INSPECTION_SCHEDULED: "Inspección programada", COMMISSIONING: "Puesta en marcha", EMERGENCY_SHUTDOWN: "Parada de emergencia",
  },
  actions: {
    approve: "Aprobar", reject: "Rechazar", edit: "Editar solicitud", deleteRequest: "Eliminar solicitud",
    copy: "Copiar enlace", copied: "Enlace copiado",
  },
  dialogs: {
    newTitle: "Nueva solicitud", editTitle: "Editar solicitud", approveTitle: "Aprobar solicitud",
    approveHint: "Esto crea una orden de trabajo a partir de la solicitud.", assetStatus: "Estado del activo",
    rejectTitle: "Rechazar solicitud", reason: "Motivo del rechazo",
  },
  messages: {
    missing: "Completa los campos obligatorios: {{fields}}.",
    confirmDelete: "¿Eliminar esta solicitud? No se puede deshacer.",
  },
  portal: {
    title: "Portales de solicitudes", new: "Nuevo portal",
    portalTitle: "Título", welcome: "Mensaje de bienvenida", fields: "Campos del formulario", show: "Mostrar", required: "Obligatorio",
    choice: "Opción", anyone: "Cualquiera puede elegir", restrict: "Solo este",
    downloadQr: "Descargar", printQr: "Imprimir", qr: "Código QR",
    qrHelp: "Imprímelo o muéstralo en el lugar. La gente lo escanea para enviar una solicitud.",
    edit: "Editar portal", delete: "Eliminar portal", confirmDelete: "¿Eliminar este portal? Su enlace dejará de funcionar.",
    fieldType: {
      DESCRIPTION: "Descripción", CONTACT: "Contacto", IMAGE: "Foto", FILES: "Archivos", LOCATION: "Ubicación", ASSET: "Activo",
    },
  },
  public: {
    captchaFailed: "Falló la verificación antirrobots. Inténtalo de nuevo.",
    notFound: "Este formulario de solicitud no está disponible.", send: "Enviar solicitud",
    sent: "Gracias. Tu solicitud fue enviada.", addPhoto: "Agregar foto", addFiles: "Agregar archivos",
    remove: "Quitar", pickAsset: "Elige un activo", pickLocation: "Elige una ubicación",
    fixedAsset: "Activo: {{name}}", fixedLocation: "Ubicación: {{name}}",
    needPhoto: "Agrega una foto.", needFile: "Agrega un archivo.", failed: "No se pudo enviar la solicitud.",
  },
};

export default { "en-CA": en, "fr-CA": fr, "es-419": es };
