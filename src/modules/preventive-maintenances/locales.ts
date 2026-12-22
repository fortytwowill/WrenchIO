const en = {
  nav: "Preventive maintenance",
  title: "Preventive maintenance",
  newPM: "New preventive maintenance",
  fields: {
    checklist: "Checklist", customId: "ID", name: "Name", status: "Status", asset: "Asset", location: "Location",
    nextWorkOrderDate: "Next work order", schedule: "Schedule", every: "Repeats", period: "Period", basedOn: "Based on",
    startsOn: "Starts on", endsOn: "Ends on", dueDateDelay: "Due after (days)", days: "On",
    workOrder: "Work order template", title: "Work order title", description: "Description",
    priority: "Priority", primaryUser: "Assigned to", assignedTo: "Also assigned to", team: "Team",
    category: "Category", estimatedDuration: "Estimated hours", requiredSignature: "Requires signature",
    files: "Files", image: "Photo",
  },
  unit: { DAILY: "days", WEEKLY: "weeks", MONTHLY: "months", YEARLY: "years" },
  basedOn: { SCHEDULED_DATE: "Scheduled date", COMPLETED_DATE: "Completed date" },
  priority: { NONE: "None", LOW: "Low", MEDIUM: "Medium", HIGH: "High" },
  status: { PAUSED: "Paused", ACTIVE: "Active" },
  everyUnit: "Every {{count}} {{unit}}",
  actions: {
    editChecklist: "Edit checklist", edit: "Edit", deletePM: "Delete preventive maintenance", trigger: "Create work order now",
    resume: "Resume",
  },
  dialogs: { duplicateTitle: "Duplicate preventive maintenance", newTitle: "New preventive maintenance", editTitle: "Edit preventive maintenance" },
  messages: {
    noTasks: "No tasks yet.",
    confirmDelete: "Delete this preventive maintenance? Its scheduled work orders stop.",
    paused: "Paused because its last work orders were not touched. Resume it to schedule again.",
    created: "Work order created",
  },
  recent: { title: "Recent work orders", none: "No work orders yet." },
};

const fr: typeof en = {
  nav: "Maintenance préventive",
  title: "Maintenance préventive",
  newPM: "Nouvelle maintenance préventive",
  fields: {
    checklist: "Liste de contrôle", customId: "ID", name: "Nom", status: "Statut", asset: "Équipement", location: "Emplacement",
    nextWorkOrderDate: "Prochain ordre de travail", schedule: "Récurrence", every: "Répétition", period: "Période", basedOn: "Basée sur",
    startsOn: "Commence le", endsOn: "Se termine le", dueDateDelay: "Échéance après (jours)", days: "Les",
    workOrder: "Modèle d'ordre de travail", title: "Titre de l'ordre de travail", description: "Description",
    priority: "Priorité", primaryUser: "Assigné à", assignedTo: "Aussi assigné à", team: "Équipe",
    category: "Catégorie", estimatedDuration: "Heures estimées", requiredSignature: "Signature requise",
    files: "Fichiers", image: "Photo",
  },
  unit: { DAILY: "jours", WEEKLY: "semaines", MONTHLY: "mois", YEARLY: "ans" },
  basedOn: { SCHEDULED_DATE: "Date planifiée", COMPLETED_DATE: "Date de réalisation" },
  priority: { NONE: "Aucune", LOW: "Basse", MEDIUM: "Moyenne", HIGH: "Haute" },
  status: { PAUSED: "En pause", ACTIVE: "Active" },
  everyUnit: "Tous les {{count}} {{unit}}",
  actions: {
    editChecklist: "Modifier la liste", edit: "Modifier", deletePM: "Supprimer la maintenance préventive", trigger: "Créer l'ordre de travail maintenant",
    resume: "Reprendre",
  },
  dialogs: { duplicateTitle: "Dupliquer la maintenance préventive", newTitle: "Nouvelle maintenance préventive", editTitle: "Modifier la maintenance préventive" },
  messages: {
    noTasks: "Aucune tâche.",
    confirmDelete: "Supprimer cette maintenance préventive? Ses ordres de travail planifiés s'arrêtent.",
    paused: "En pause, car ses derniers ordres de travail n'ont pas été traités. Reprenez-la pour replanifier.",
    created: "Ordre de travail créé",
  },
  recent: { title: "Ordres de travail récents", none: "Aucun ordre de travail pour l'instant." },
};

const es: typeof en = {
  nav: "Mantenimiento preventivo",
  title: "Mantenimiento preventivo",
  newPM: "Nuevo mantenimiento preventivo",
  fields: {
    checklist: "Lista de verificación", customId: "ID", name: "Nombre", status: "Estado", asset: "Activo", location: "Ubicación",
    nextWorkOrderDate: "Próxima orden de trabajo", schedule: "Programación", every: "Se repite", period: "Periodo", basedOn: "Según",
    startsOn: "Comienza el", endsOn: "Termina el", dueDateDelay: "Vence después de (días)", days: "Los días",
    workOrder: "Plantilla de orden de trabajo", title: "Título de la orden de trabajo", description: "Descripción",
    priority: "Prioridad", primaryUser: "Asignado a", assignedTo: "También asignado a", team: "Equipo",
    category: "Categoría", estimatedDuration: "Horas estimadas", requiredSignature: "Requiere firma",
    files: "Archivos", image: "Foto",
  },
  unit: { DAILY: "días", WEEKLY: "semanas", MONTHLY: "meses", YEARLY: "años" },
  basedOn: { SCHEDULED_DATE: "Fecha programada", COMPLETED_DATE: "Fecha de finalización" },
  priority: { NONE: "Ninguna", LOW: "Baja", MEDIUM: "Media", HIGH: "Alta" },
  status: { PAUSED: "En pausa", ACTIVE: "Activo" },
  everyUnit: "Cada {{count}} {{unit}}",
  actions: {
    editChecklist: "Editar lista", edit: "Editar", deletePM: "Eliminar mantenimiento preventivo",
    trigger: "Crear orden de trabajo ahora", resume: "Reanudar",
  },
  dialogs: { duplicateTitle: "Duplicar mantenimiento preventivo", newTitle: "Nuevo mantenimiento preventivo", editTitle: "Editar mantenimiento preventivo" },
  messages: {
    noTasks: "Aún no hay tareas.",
    confirmDelete: "¿Eliminar este mantenimiento preventivo? Sus órdenes de trabajo programadas se detendrán.",
    paused: "En pausa porque no se atendieron sus últimas órdenes de trabajo. Reanúdalo para volver a programar.",
    created: "Orden de trabajo creada",
  },
  recent: { title: "Órdenes de trabajo recientes", none: "Aún no hay órdenes de trabajo." },
};

export default { "en-CA": en, "fr-CA": fr, "es-419": es };
