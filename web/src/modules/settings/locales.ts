const en = {
  nav: "Settings",
  title: "Settings",
  tabs: { company: "Company", preferences: "Preferences", profile: "My profile", password: "Password" },
  company: {
    name: "Company name",
    email: "Email",
    phone: "Phone",
    website: "Website",
    address: "Address",
    city: "City",
    state: "State or province",
    zipCode: "ZIP or postal code",
  },
  preferences: {
    language: "Company language",
    currency: "Currency",
    dateFormat: "Date format",
    dateFormats: { MMDDYY: "Month/Day/Year (MM/DD/YY)", DDMMYY: "Day/Month/Year (DD/MM/YY)" },
    timeZone: "Time zone",
  },
  profile: {
    firstName: "First name",
    lastName: "Last name",
    phone: "Phone",
    jobTitle: "Job title",
    rate: "Hourly rate",
    language: "My language",
  },
  password: {
    current: "Current password",
    new: "New password",
    confirm: "Confirm new password",
    rule: "At least 8 characters. Common passwords are refused.",
    submit: "Change password",
    mismatch: "The new passwords do not match.",
  },
};

const fr: typeof en = {
  nav: "Paramètres",
  title: "Paramètres",
  tabs: { company: "Entreprise", preferences: "Préférences", profile: "Mon profil", password: "Mot de passe" },
  company: {
    name: "Nom de l'entreprise",
    email: "Courriel",
    phone: "Téléphone",
    website: "Site web",
    address: "Adresse",
    city: "Ville",
    state: "Province ou État",
    zipCode: "Code postal",
  },
  preferences: {
    language: "Langue de l'entreprise",
    currency: "Devise",
    dateFormat: "Format de date",
    dateFormats: { MMDDYY: "Mois/Jour/Année (MM/JJ/AA)", DDMMYY: "Jour/Mois/Année (JJ/MM/AA)" },
    timeZone: "Fuseau horaire",
  },
  profile: {
    firstName: "Prénom",
    lastName: "Nom",
    phone: "Téléphone",
    jobTitle: "Titre du poste",
    rate: "Taux horaire",
    language: "Ma langue",
  },
  password: {
    current: "Mot de passe actuel",
    new: "Nouveau mot de passe",
    confirm: "Confirmer le nouveau mot de passe",
    rule: "Au moins 8 caractères. Les mots de passe courants sont refusés.",
    submit: "Changer le mot de passe",
    mismatch: "Les nouveaux mots de passe ne correspondent pas.",
  },
};

export default { en, fr };
