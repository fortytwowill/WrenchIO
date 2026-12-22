const en = {
  nav: "Preventive maintenance",
  title: "Preventive maintenance",
  newPM: "New preventive maintenance",
  fields: {
    customId: "ID", name: "Name", status: "Status", asset: "Asset", location: "Location",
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
    edit: "Edit", deletePM: "Delete preventive maintenance", trigger: "Create work order now",
    resume: "Resume",
  },
  dialogs: { newTitle: "New preventive maintenance", editTitle: "Edit preventive maintenance" },
  messages: {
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
    customId: "ID", name: "Nom", status: "Statut", asset: "Équipement", location: "Emplacement",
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
    edit: "Modifier", deletePM: "Supprimer la maintenance préventive", trigger: "Créer l'ordre de travail maintenant",
    resume: "Reprendre",
  },
  dialogs: { newTitle: "Nouvelle maintenance préventive", editTitle: "Modifier la maintenance préventive" },
  messages: {
    confirmDelete: "Supprimer cette maintenance préventive ? Ses ordres de travail planifiés s'arrêtent.",
    paused: "En pause, car ses derniers ordres de travail n'ont pas été traités. Reprenez-la pour replanifier.",
    created: "Ordre de travail créé",
  },
  recent: { title: "Ordres de travail récents", none: "Aucun ordre de travail pour l'instant." },
};

export default { en, fr };
