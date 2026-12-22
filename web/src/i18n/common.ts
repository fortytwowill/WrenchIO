const en = {
  appName: "Upkeeper",
  nav: {
    more: "More", menu: "Menu", signOut: "Sign out", search: "Search",
    signOutPending: "Some changes are not sent yet. Signing out deletes them. Sign out anyway?",
  },
  actions: {
    add: "Add", create: "Create", save: "Save", cancel: "Cancel", delete: "Delete", edit: "Edit",
    back: "Back", close: "Close", retry: "Try again", confirm: "Confirm", upload: "Add files", remove: "Remove",
  },
  state: {
    loading: "Loading", empty: "Nothing here yet", error: "Something went wrong",
    offline: "You're offline. Showing saved data.", pending: "{{count}} change(s) waiting to sync",
    queued: "Saved on this device. It will be sent when you are back online.",
    notSent: "A saved change was refused",
    noResults: "No results",
  },
  confirmDelete: "Delete this? This cannot be undone.",
  saved: "Saved",
  deleted: "Deleted",
  required: "Required",
  none: "None",
  yes: "Yes",
  no: "No",
  pageOf: "{{total}} total",
  sortBy: "Sort by",
  notAllowed: "You don't have access to this page.",
  notFound: "Page not found",
  source: "Source code (AGPL-3.0)",
  theme: { light: "Light", dark: "Dark", auto: "System", label: "Colour theme" },
  language: "Language",
};

const fr: typeof en = {
  appName: "Upkeeper",
  nav: {
    more: "Plus", menu: "Menu", signOut: "Se déconnecter", search: "Rechercher",
    signOutPending: "Des modifications ne sont pas envoyées. La déconnexion les supprime. Continuer ?",
  },
  actions: {
    add: "Ajouter", create: "Créer", save: "Enregistrer", cancel: "Annuler", delete: "Supprimer", edit: "Modifier",
    back: "Retour", close: "Fermer", retry: "Réessayer", confirm: "Confirmer", upload: "Ajouter des fichiers", remove: "Retirer",
  },
  state: {
    loading: "Chargement", empty: "Rien pour l'instant", error: "Une erreur est survenue",
    offline: "Hors ligne. Données enregistrées affichées.", pending: "{{count}} modification(s) en attente de synchro",
    queued: "Enregistré sur l'appareil. Envoi au retour du réseau.",
    notSent: "Une modification enregistrée a été refusée",
    noResults: "Aucun résultat",
  },
  confirmDelete: "Supprimer ? Action irréversible.",
  saved: "Enregistré",
  deleted: "Supprimé",
  required: "Obligatoire",
  none: "Aucun",
  yes: "Oui",
  no: "Non",
  pageOf: "{{total}} au total",
  sortBy: "Trier par",
  notAllowed: "Vous n'avez pas accès à cette page.",
  notFound: "Page introuvable",
  source: "Code source (AGPL-3.0)",
  theme: { light: "Clair", dark: "Sombre", auto: "Système", label: "Thème" },
  language: "Langue",
};

export default { en, fr };
