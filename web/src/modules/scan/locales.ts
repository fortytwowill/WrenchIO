const en = {
  nav: "Scan",
  title: "Scan",
  hint: "Point the camera at an asset QR code or barcode, or type the code below.",
  starting: "Starting camera…",
  scanning: "Camera on. Hold the code in the frame.",
  denied: "Camera access is blocked. Allow the camera for this site in your browser settings, then try again.",
  unavailable: "No camera is available here. Type the code below instead.",
  retry: "Try the camera again",
  manualLabel: "Asset code or barcode",
  manualSubmit: "Open asset",
  lookupFailed: "No asset matches this code.",
  busy: "Looking up the asset…",
};

const fr: typeof en = {
  nav: "Scanner",
  title: "Scanner",
  hint: "Pointez la caméra sur le QR code ou le code-barres d'un actif, ou saisissez le code ci-dessous.",
  starting: "Démarrage de la caméra…",
  scanning: "Caméra active. Placez le code dans le cadre.",
  denied: "L'accès à la caméra est bloqué. Autorisez la caméra pour ce site dans les réglages du navigateur, puis réessayez.",
  unavailable: "Aucune caméra disponible ici. Saisissez le code ci-dessous.",
  retry: "Réessayer la caméra",
  manualLabel: "Code d'actif ou code-barres",
  manualSubmit: "Ouvrir l'actif",
  lookupFailed: "Aucun actif ne correspond à ce code.",
  busy: "Recherche de l'actif…",
};

export default { en, fr };
