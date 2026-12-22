const en = {
  email: "Email", password: "Password", signIn: "Sign in", failed: "Wrong email or password.",
  createAccount: "Create account", signUpFailed: "Could not create the account.",
  firstName: "First name", lastName: "Last name", phone: "Phone", companyName: "Company",
  passwordRule: "At least 8 characters. Common passwords are refused.",
  forgot: "Forgot password?", resetTitle: "Reset password", resetSend: "Send reset link",
  resetSent: "If that address has an account, a message is on its way.",
  checkEmail: "Account created. Open the link we emailed you, then sign in.",
  inviteInvalid: "This invitation link is invalid or has expired. Ask for a new one.",
};
const fr: typeof en = {
  email: "Courriel", password: "Mot de passe", signIn: "Se connecter", failed: "Courriel ou mot de passe incorrect.",
  createAccount: "Créer un compte", signUpFailed: "Impossible de créer le compte.",
  firstName: "Prénom", lastName: "Nom", phone: "Téléphone", companyName: "Entreprise",
  passwordRule: "Au moins 8 caractères. Les mots de passe courants sont refusés.",
  forgot: "Mot de passe oublié ?", resetTitle: "Réinitialiser le mot de passe", resetSend: "Envoyer le lien",
  resetSent: "Si cette adresse a un compte, un message est en route.",
  checkEmail: "Compte créé. Ouvrez le lien reçu par courriel, puis connectez-vous.",
  inviteInvalid: "Ce lien d'invitation est invalide ou expiré. Demandez-en un nouveau.",
};
export default { en, fr };
