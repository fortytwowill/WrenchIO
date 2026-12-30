const en = {
  nav: "Work orders",
  fields: {
    title: "Title", status: "Status", priority: "Priority", dueDate: "Due", description: "Description",
    estimatedStart: "Estimated start", estimatedDuration: "Estimated duration", hours: "hours",
    asset: "Asset", location: "Location", team: "Team", primaryUser: "Primary user", assignees: "Assignees",
    category: "Category", customers: "Customers", createdAt: "Created", image: "Photo", files: "Files",
    requiredSignature: "Signature required on completion", archived: "Archived", completedBy: "Completed by",
    completedOn: "Completed on", feedback: "Feedback", signature: "Signature",
  },
  filters: {
    status: "Status", priority: "Priority", assignee: "Assignee", more: "More filters", moreCount: "More filters ({{count}})",
    customer: "Customer", createdBy: "Created by", createdFrom: "Created from", createdTo: "Created to",
    dueBefore: "Due on or before", completedFrom: "Completed from", completedTo: "Completed to",
    archived: "Show archived only", reset: "Reset filters",
  },
  actions: {
    duplicate: "Duplicate", new: "New work order", edit: "Edit", start: "Start", resume: "Resume", complete: "Complete", reopen: "Reopen",
    archive: "Archive", unarchive: "Unarchive", remove: "Remove",
    to: { ON_HOLD: "Put on hold", COMPLETE: "Complete" },
  },
  complete: {
    title: "Complete work order", feedback: "Feedback", signature: "Signature",
    signatureRequired: "A signature is required to complete this work order.", clearSignature: "Clear signature",
  },
  confirmDeleteWorkOrder: "Delete this work order and everything on it? This cannot be undone.",
  tasks: {
    title: "Checklist", empty: "No tasks on this work order.", edit: "Edit checklist", add: "Add task", none: "No tasks yet.",
    applyChecklist: "Add from a saved checklist", number: "Task {{number}}", label: "Task", type: "Answer type",
    options: "Choices", optionsHelp: "Press Enter after each choice.", meter: "Meter", user: "Assigned to", asset: "Asset",
    moveUp: "Move {{name}} up", moveDown: "Move {{name}} down", removeNamed: "Remove {{name}}",
    types: { SUBTASK: "Status", NUMBER: "Number", TEXT: "Text", INSPECTION: "Inspection", MULTIPLE: "Multiple choice", METER: "Meter reading" },
  },
  inspection: { PASS: "Pass", FLAG: "Flag", FAIL: "Fail" },
  time: {
    title: "Time", empty: "No time logged.", add: "Add time", start: "Start timer", stop: "Stop timer",
    running: "Running", startedAt: "Started at", minutes: "Minutes", category: "Time category",
  },
  costs: {
    title: "Additional costs", empty: "No additional costs.", add: "Add cost", description: "Description",
    amount: "Amount", date: "Date", category: "Cost category",
  },
  parts: { title: "Parts used", empty: "No parts used.", add: "Add a part", quantity: "Quantity" },
  comments: { title: "Comments", empty: "No comments yet.", placeholder: "Write a comment", send: "Send", deletedUser: "Deleted user" },
  views: { label: "View", list: "List", board: "Board", calendar: "Calendar", workload: "Workload", columns: "Columns" },
  savedViews: {
    open: "Saved views", title: "Saved views", empty: "No saved views yet. Set the filters, then save them here.",
    name: "Name", rename: "Rename", confirmDelete: "Delete this saved view?", save: "Save current view",
  },
  calendar: {
    previous: "Previous", next: "Next", today: "Today", range: "Range", month: "Month", week: "Week",
    weekOf: "Week of {{date}}", addOn: "New work order on {{date}}", pm: "Preventive maintenance",
    empty: "Nothing scheduled this month.",
  },
  board: { empty: "No work orders.", truncated: "Showing the first {{count}}. Use filters to narrow down.", move: "Move {{name}}" },
  workload: {
    people: "People", load: "{{allocated}} of {{capacity}}", over: "Over capacity", unscheduled: "Unscheduled",
    noneUnscheduled: "Everything is scheduled.", schedule: "Schedule {{name}}", unschedule: "Remove from schedule",
    date: "Date", person: "Person", pickPerson: "Choose a person.",
  },
  links: {
    title: "Linked work orders", add: "Link a work order", empty: "No linked work orders.", type: "Link type",
    workOrder: "Work order", pick: "Choose a work order.", confirmDelete: "Remove this link?",
    types: {
      BLOCKS: "Blocks", BLOCKED_BY: "Blocked by", DUPLICATE_OF: "Duplicate of", DUPLICATED_BY: "Duplicated by",
      SPLIT_FROM: "Split from", SPLIT_TO: "Split into", RELATED_TO: "Related to",
    },
  },
  report: {
    open: "PDF report", download: "Download PDF", send: "Email report", sendAction: "Send", include: "Include in the report",
    recipients: "Customers and contractors", message: "Message", noRecipient: "Choose at least one recipient.",
    sent: "Report sent.",
    fields: {
      workOrderInformation: "Work order information", priority: "Priority", estimatedTime: "Estimated duration",
      locationAddress: "Location", tasks: "Checklist", cost: "Costs", comments: "Comments",
      workOrderHistory: "History", relations: "Linked work orders", files: "Files", signature: "Signature",
    },
  },
  form: { missing: "Fill in the required fields: {{fields}}." },
};

const fr: typeof en = {
  nav: "Ordres de travail",
  fields: {
    title: "Titre", status: "Statut", priority: "Priorité", dueDate: "Échéance", description: "Description",
    estimatedStart: "Début estimé", estimatedDuration: "Durée estimée", hours: "heures",
    asset: "Équipement", location: "Emplacement", team: "Équipe", primaryUser: "Responsable", assignees: "Assignés",
    category: "Catégorie", customers: "Clients", createdAt: "Créé le", image: "Photo", files: "Fichiers",
    requiredSignature: "Signature requise à la clôture", archived: "Archivé", completedBy: "Terminé par",
    completedOn: "Terminé le", feedback: "Commentaire de clôture", signature: "Signature",
  },
  filters: {
    status: "Statut", priority: "Priorité", assignee: "Assigné", more: "Plus de filtres", moreCount: "Plus de filtres ({{count}})",
    customer: "Client", createdBy: "Créé par", createdFrom: "Créé à partir du", createdTo: "Créé jusqu'au",
    dueBefore: "Échéance au plus tard le", completedFrom: "Terminé à partir du", completedTo: "Terminé jusqu'au",
    archived: "Afficher seulement les archivés", reset: "Réinitialiser les filtres",
  },
  actions: {
    duplicate: "Dupliquer", new: "Nouvel ordre de travail", edit: "Modifier", start: "Démarrer", resume: "Reprendre", complete: "Terminer",
    reopen: "Rouvrir", archive: "Archiver", unarchive: "Désarchiver", remove: "Retirer",
    to: { ON_HOLD: "Mettre en pause", COMPLETE: "Terminer" },
  },
  complete: {
    title: "Terminer l'ordre de travail", feedback: "Commentaire", signature: "Signature",
    signatureRequired: "Une signature est requise pour terminer cet ordre de travail.", clearSignature: "Effacer la signature",
  },
  confirmDeleteWorkOrder: "Supprimer cet ordre de travail et tout son contenu? Action irréversible.",
  tasks: {
    title: "Liste de contrôle", empty: "Aucune tâche sur cet ordre de travail.", edit: "Modifier la liste", add: "Ajouter une tâche",
    none: "Aucune tâche.", applyChecklist: "Ajouter depuis une liste enregistrée", number: "Tâche {{number}}", label: "Tâche",
    type: "Type de réponse", options: "Choix", optionsHelp: "Appuyez sur Entrée après chaque choix.", meter: "Compteur",
    user: "Assignée à", asset: "Équipement", moveUp: "Monter {{name}}", moveDown: "Descendre {{name}}",
    removeNamed: "Retirer {{name}}",
    types: { SUBTASK: "Statut", NUMBER: "Nombre", TEXT: "Texte", INSPECTION: "Inspection", MULTIPLE: "Choix multiple", METER: "Relevé de compteur" },
  },
  inspection: { PASS: "Conforme", FLAG: "À surveiller", FAIL: "Non conforme" },
  time: {
    title: "Temps", empty: "Aucun temps saisi.", add: "Ajouter du temps", start: "Démarrer le chrono",
    stop: "Arrêter le chrono", running: "En cours", startedAt: "Début", minutes: "Minutes", category: "Catégorie de temps",
  },
  costs: {
    title: "Coûts supplémentaires", empty: "Aucun coût supplémentaire.", add: "Ajouter un coût",
    description: "Description", amount: "Montant", date: "Date", category: "Catégorie de coût",
  },
  parts: { title: "Pièces utilisées", empty: "Aucune pièce utilisée.", add: "Ajouter une pièce", quantity: "Quantité" },
  comments: { title: "Commentaires", empty: "Aucun commentaire.", placeholder: "Écrire un commentaire", send: "Envoyer", deletedUser: "Utilisateur supprimé" },
  views: { label: "Vue", list: "Liste", board: "Tableau", calendar: "Calendrier", workload: "Charge de travail", columns: "Colonnes" },
  savedViews: {
    open: "Vues enregistrées", title: "Vues enregistrées", empty: "Aucune vue enregistrée. Réglez les filtres, puis enregistrez-les ici.",
    name: "Nom", rename: "Renommer", confirmDelete: "Supprimer cette vue enregistrée ?", save: "Enregistrer la vue actuelle",
  },
  calendar: {
    previous: "Précédent", next: "Suivant", today: "Aujourd'hui", range: "Période", month: "Mois", week: "Semaine",
    weekOf: "Semaine du {{date}}", addOn: "Nouvel ordre de travail le {{date}}", pm: "Maintenance préventive",
    empty: "Rien de prévu ce mois-ci.",
  },
  board: { empty: "Aucun ordre de travail.", truncated: "Les {{count}} premiers sont affichés. Filtrez pour préciser.", move: "Déplacer {{name}}" },
  workload: {
    people: "Personnes", load: "{{allocated}} sur {{capacity}}", over: "Capacité dépassée", unscheduled: "Non planifiés",
    noneUnscheduled: "Tout est planifié.", schedule: "Planifier {{name}}", unschedule: "Retirer de l'horaire",
    date: "Date", person: "Personne", pickPerson: "Choisissez une personne.",
  },
  links: {
    title: "Ordres de travail liés", add: "Lier un ordre de travail", empty: "Aucun ordre de travail lié.", type: "Type de lien",
    workOrder: "Ordre de travail", pick: "Choisissez un ordre de travail.", confirmDelete: "Retirer ce lien?",
    types: {
      BLOCKS: "Bloque", BLOCKED_BY: "Bloqué par", DUPLICATE_OF: "Doublon de", DUPLICATED_BY: "A pour doublon",
      SPLIT_FROM: "Séparé de", SPLIT_TO: "Divisé en", RELATED_TO: "Associé à",
    },
  },
  report: {
    open: "Rapport PDF", download: "Télécharger le PDF", send: "Envoyer le rapport", sendAction: "Envoyer",
    include: "Inclure dans le rapport", recipients: "Clients et entrepreneurs", message: "Message",
    noRecipient: "Choisissez au moins un destinataire.", sent: "Rapport envoyé.",
    fields: {
      workOrderInformation: "Renseignements sur l'ordre de travail", priority: "Priorité", estimatedTime: "Durée estimée",
      locationAddress: "Emplacement", tasks: "Liste de contrôle", cost: "Coûts", comments: "Commentaires",
      workOrderHistory: "Historique", relations: "Ordres de travail liés", files: "Fichiers", signature: "Signature",
    },
  },
  form: { missing: "Remplissez les champs obligatoires : {{fields}}." },
};

const es: typeof en = {
  nav: "Órdenes de trabajo",
  fields: {
    title: "Título", status: "Estado", priority: "Prioridad", dueDate: "Vence", description: "Descripción",
    estimatedStart: "Inicio estimado", estimatedDuration: "Duración estimada", hours: "horas",
    asset: "Activo", location: "Ubicación", team: "Equipo", primaryUser: "Responsable", assignees: "Asignados",
    category: "Categoría", customers: "Clientes", createdAt: "Creada", image: "Foto", files: "Archivos",
    requiredSignature: "Requiere firma al completar", archived: "Archivada", completedBy: "Completada por",
    completedOn: "Completada el", feedback: "Comentarios de cierre", signature: "Firma",
  },
  filters: {
    status: "Estado", priority: "Prioridad", assignee: "Asignado", more: "Más filtros", moreCount: "Más filtros ({{count}})",
    customer: "Cliente", createdBy: "Creada por", createdFrom: "Creada desde", createdTo: "Creada hasta",
    dueBefore: "Vence a más tardar el", completedFrom: "Completada desde", completedTo: "Completada hasta",
    archived: "Mostrar solo archivadas", reset: "Restablecer filtros",
  },
  actions: {
    duplicate: "Duplicar", new: "Nueva orden de trabajo", edit: "Editar", start: "Iniciar", resume: "Reanudar",
    complete: "Completar", reopen: "Reabrir", archive: "Archivar", unarchive: "Desarchivar", remove: "Quitar",
    to: { ON_HOLD: "Pausar", COMPLETE: "Completar" },
  },
  complete: {
    title: "Completar orden de trabajo", feedback: "Comentarios", signature: "Firma",
    signatureRequired: "Se requiere una firma para completar esta orden de trabajo.", clearSignature: "Borrar firma",
  },
  confirmDeleteWorkOrder: "¿Eliminar esta orden de trabajo y todo su contenido? No se puede deshacer.",
  tasks: {
    title: "Lista de verificación", empty: "Esta orden de trabajo no tiene tareas.", edit: "Editar lista", add: "Agregar tarea", none: "Aún no hay tareas.",
    applyChecklist: "Agregar desde una lista guardada", number: "Tarea {{number}}", label: "Tarea", type: "Tipo de respuesta",
    options: "Opciones", optionsHelp: "Presiona Intro después de cada opción.", meter: "Medidor", user: "Asignada a", asset: "Activo",
    moveUp: "Subir {{name}}", moveDown: "Bajar {{name}}", removeNamed: "Quitar {{name}}",
    types: { SUBTASK: "Estado", NUMBER: "Número", TEXT: "Texto", INSPECTION: "Inspección", MULTIPLE: "Opción múltiple", METER: "Lectura de medidor" },
  },
  inspection: { PASS: "Aprobado", FLAG: "Revisar", FAIL: "Rechazado" },
  time: {
    title: "Tiempo", empty: "No hay tiempo registrado.", add: "Agregar tiempo", start: "Iniciar cronómetro",
    stop: "Detener cronómetro", running: "En curso", startedAt: "Inicio", minutes: "Minutos", category: "Categoría de tiempo",
  },
  costs: {
    title: "Costos adicionales", empty: "No hay costos adicionales.", add: "Agregar costo", description: "Descripción",
    amount: "Monto", date: "Fecha", category: "Categoría de costo",
  },
  parts: { title: "Repuestos usados", empty: "No se usaron repuestos.", add: "Agregar un repuesto", quantity: "Cantidad" },
  comments: { title: "Comentarios", empty: "Aún no hay comentarios.", placeholder: "Escribe un comentario", send: "Enviar", deletedUser: "Usuario eliminado" },
  views: { label: "Vista", list: "Lista", board: "Tablero", calendar: "Calendario", workload: "Carga de trabajo", columns: "Columnas" },
  savedViews: {
    open: "Vistas guardadas", title: "Vistas guardadas", empty: "Aún no hay vistas guardadas. Ajusta los filtros y guárdalos aquí.",
    name: "Nombre", rename: "Cambiar nombre", confirmDelete: "¿Eliminar esta vista guardada?", save: "Guardar vista actual",
  },
  calendar: {
    previous: "Anterior", next: "Siguiente", today: "Hoy", range: "Periodo", month: "Mes", week: "Semana",
    weekOf: "Semana del {{date}}", addOn: "Nueva orden de trabajo el {{date}}", pm: "Mantenimiento preventivo",
    empty: "No hay nada programado este mes.",
  },
  board: { empty: "No hay órdenes de trabajo.", truncated: "Se muestran las primeras {{count}}. Usa los filtros para acotar.", move: "Mover {{name}}" },
  workload: {
    people: "Personas", load: "{{allocated}} de {{capacity}}", over: "Capacidad excedida", unscheduled: "Sin programar",
    noneUnscheduled: "Todo está programado.", schedule: "Programar {{name}}", unschedule: "Quitar de la programación",
    date: "Fecha", person: "Persona", pickPerson: "Elige una persona.",
  },
  links: {
    title: "Órdenes de trabajo vinculadas", add: "Vincular una orden de trabajo", empty: "No hay órdenes vinculadas.", type: "Tipo de vínculo",
    workOrder: "Orden de trabajo", pick: "Elige una orden de trabajo.", confirmDelete: "¿Quitar este vínculo?",
    types: {
      BLOCKS: "Bloquea", BLOCKED_BY: "Bloqueada por", DUPLICATE_OF: "Duplicado de", DUPLICATED_BY: "Duplicada por",
      SPLIT_FROM: "Separada de", SPLIT_TO: "Dividida en", RELATED_TO: "Relacionada con",
    },
  },
  report: {
    open: "Informe PDF", download: "Descargar PDF", send: "Enviar informe", sendAction: "Enviar", include: "Incluir en el informe",
    recipients: "Clientes y contratistas", message: "Mensaje", noRecipient: "Elige al menos un destinatario.",
    sent: "Informe enviado.",
    fields: {
      workOrderInformation: "Información de la orden", priority: "Prioridad", estimatedTime: "Duración estimada",
      locationAddress: "Ubicación", tasks: "Lista de verificación", cost: "Costos", comments: "Comentarios",
      workOrderHistory: "Historial", relations: "Órdenes vinculadas", files: "Archivos", signature: "Firma",
    },
  },
  form: { missing: "Completa los campos obligatorios: {{fields}}." },
};

export default { "en-CA": en, "fr-CA": fr, "es-419": es };
