// Pure data: no imports, so the web app can preselect columns exactly as the server matches them.

export interface ImportColumn {
  /** Field of the import row. */
  key: string;
  /** Accepted CSV headers: the en/fr/es template and export headers. */
  headers: string[];
  required?: boolean;
  /** What the cell holds; text when left out. */
  type?: "number" | "date";
  min?: number;
  max?: number;
  /** The record's column, when it is named differently. */
  column?: string;
}

/** Days between two readings of a meter. More would put the next reading past the last date a program can hold. */
export const MAX_UPDATE_FREQUENCY = 1_000_000;

export const IMPORT_COLUMNS = {
  WORK_ORDER: [
    { key: "id", headers: ["ID"], type: "number" },
    { key: "title", headers: ["Title", "Titre", "Título"], required: true },
    { key: "status", headers: ["Status", "Statut", "Estado"] },
    { key: "priority", headers: ["Priority", "Priorité", "Prioridad"] },
    { key: "description", headers: ["Description", "Descripción"] },
    { key: "dueDate", headers: ["Due Date", "Date d'échéance", "Fecha de vencimiento"], type: "date" },
    { key: "estimatedDuration", headers: ["Estimated Hours", "Heures estimées", "Horas estimadas", "Estimated Duration", "Duración estimada"], type: "number" },
    { key: "requiredSignature", headers: ["Requires Signature", "Nécessite une signature", "Requiere firma", "Necessite une signature"] },
    { key: "category", headers: ["Category", "Catégorie", "Categoría"] },
    { key: "locationName", headers: ["Location Name", "Nom de l'emplacement", "Ubicación", "Nom de l'Emplacement"] },
    { key: "teamName", headers: ["Team Name", "Nom de l'équipe", "Nombre del equipo", "Nom de l'Equipe"] },
    { key: "primaryUserEmail", headers: ["Primary User", "Travailleur principal", "Usuario principal", "Travailleur Principal"] },
    { key: "assignedToEmails", headers: ["Assigned To", "Assigné à", "Asignado a"] },
    { key: "assetName", headers: ["Asset Name", "Nom de l'équipement", "Nombre del activo", "Nom de l'Equipement"] },
    { key: "completedByEmail", headers: ["Completed By", "Terminé par", "Completado por"] },
    { key: "completedOn", headers: ["Completed On", "Terminé le", "Completado el"], type: "date" },
    { key: "archived", headers: ["Archived", "Archivé", "Archivado"] },
    { key: "feedback", headers: ["Feedback", "Comentarios"] },
    { key: "customersNames", headers: ["Contractors", "Prestataires", "Contratistas"] },
  ],
  ASSET: [
    { key: "id", headers: ["ID"], type: "number" },
    { key: "name", headers: ["Name", "Nom", "Nombre"], required: true },
    { key: "description", headers: ["Description", "Descripción"] },
    { key: "status", headers: ["Status", "Statut", "Estado"] },
    { key: "archived", headers: ["Archived", "Archivé", "Archivado"] },
    { key: "locationName", headers: ["Location Name", "Nom de l'emplacement", "Ubicación", "Nom de l'Emplacement"] },
    { key: "parentAssetName", headers: ["Parent Asset", "Equipement parent", "Activo principal", "Equipement Parent"], column: "parentAssetId" },
    { key: "area", headers: ["Area", "Zone", "Área", "Surface"] },
    { key: "barCode", headers: ["Barcode", "Code-barres", "Código de barras", "Code Barres"] },
    { key: "category", headers: ["Category", "Catégorie", "Categoría"] },
    { key: "primaryUserEmail", headers: ["Primary User", "Travailleur principal", "Usuario principal", "Travailleur Principal"] },
    { key: "warrantyExpirationDate", headers: ["Warranty Expiration Date", "Date d'expiration de la garantie", "Fecha de fin de la garantía", "Expiration de la garantie"], type: "date" },
    { key: "additionalInfos", headers: ["Additional Information", "Informations supplémentaires", "Información adicional"] },
    { key: "serialNumber", headers: ["Serial Number", "Numéro de série", "Número de serie"] },
    { key: "assignedToEmails", headers: ["Assigned To", "Assigné à", "Asignado a"] },
    { key: "teamsNames", headers: ["Teams", "Équipes", "Equipos", "Teams names", "Equipes", "Nombres de los equipos"] },
    { key: "partsNames", headers: ["Parts", "Pièces", "Repuestos"] },
    { key: "vendorsNames", headers: ["Vendors", "Fournisseurs", "Proveedores"] },
    { key: "customersNames", headers: ["Contractors", "Prestataires", "Contratistas"] },
    { key: "acquisitionCost", headers: ["Acquisition cost", "Coût d’acquisition", "Costo de adquisición"], type: "number" },
    { key: "model", headers: [] },
    { key: "manufacturer", headers: [] },
    { key: "power", headers: [] },
  ],
  LOCATION: [
    { key: "id", headers: ["ID"], type: "number" },
    { key: "name", headers: ["Name", "Nom", "Nombre"], required: true },
    { key: "address", headers: ["Address", "Adresse", "Dirección"] },
    { key: "parentLocationName", headers: ["Parent Location", "Emplacement parent", "Ubicación principal", "Emplacement Parent"] },
    { key: "workersEmails", headers: ["Assigned To", "Assigné à", "Asignado a", "Workers", "Travailleurs", "Trabajadores"] },
    { key: "teamsNames", headers: ["Teams", "Équipes", "Equipos", "Teams names", "Equipes", "Nombres de los equipos"] },
    { key: "vendorsNames", headers: ["Vendors", "Fournisseurs", "Proveedores"] },
    { key: "customersNames", headers: ["Contractors", "Prestataires", "Contratistas"] },
    { key: "longitude", headers: [], type: "number" },
    { key: "latitude", headers: [], type: "number" },
  ],
  METER: [
    // The headers with \uFFFD are those of an older French template, which people may still fill in.
    { key: "id", headers: ["ID"], type: "number" },
    { key: "name", headers: ["Name", "Nom", "Nombre"], required: true },
    { key: "unit", headers: ["Unit", "Unit�", "Unidad", "Unité"] },
    { key: "updateFrequency", headers: ["Update Frequency", "Fr�quence de mise � jour", "Frecuencia de actualización", "Fréquence de mise à jour"], type: "number", min: 0, max: MAX_UPDATE_FREQUENCY },
    { key: "meterCategory", headers: ["Category", "Cat�gorie", "Categoría", "Catégorie"] },
    { key: "assetName", headers: ["Asset Name", "Nom de l'�quipement", "Nombre del activo", "Nom de l'Equipement"], required: true },
    { key: "locationName", headers: ["Location Name", "Nom de l'emplacement", "Ubicación", "Nom de l'Emplacement"] },
    { key: "usersEmails", headers: ["Users", "Utilisateurs", "Usuarios", "Assigned To", "Assigné à", "Asignado a"] },
  ],
  PART: [
    { key: "id", headers: ["ID"], type: "number" },
    { key: "name", headers: ["Name", "Nom", "Nombre"], required: true },
    { key: "cost", headers: ["Cost", "Cout", "Costo", "Coût"], type: "number", min: 0 },
    { key: "category", headers: ["Category", "Catégorie", "Categoría"] },
    { key: "nonStock", headers: ["Non Stock", "Sin stock", "Hors Stock"] },
    { key: "barcode", headers: ["Barcode", "Code-barres", "Código de barras", "Code Barres"] },
    { key: "description", headers: ["Description", "Descripción"] },
    { key: "quantity", headers: ["Quantity", "Quantité", "Cantidad"], type: "number", min: 0 },
    { key: "additionalInfos", headers: ["Additional Information", "Informations supplémentaires", "Información adicional"] },
    { key: "area", headers: ["Area", "Zone", "Área", "Surface"] },
    { key: "minQuantity", headers: ["Minimum Quantity", "Quantité minimale", "Cantidad mínima"], type: "number", min: 0 },
    { key: "assignedToEmails", headers: ["Assigned To", "Assigné à", "Asignado a"] },
    { key: "customersNames", headers: ["Contractors", "Prestataires", "Contratistas"] },
    { key: "vendorsNames", headers: ["Vendors", "Fournisseurs", "Proveedores"] },
    { key: "teamsNames", headers: ["Teams", "Équipes", "Equipos", "Teams names", "Equipes", "Nombres de los equipos"] },
  ],
  PREVENTIVE_MAINTENANCE: [
    { key: "name", headers: ["Name", "Nom", "Nombre"], required: true },
    { key: "startsOn", headers: ["Starts On", "Commence le", "Comienza el"], type: "date" },
    { key: "endsOn", headers: ["Ends On", "Se termine le", "Termina el"], type: "date" },
    { key: "frequency", headers: ["Frequency", "Fréquence", "Frecuencia"], type: "number", min: 1, required: true },
    { key: "dueDateDelay", headers: ["Due Date Delay", "Délai d'échéance", "Plazo de vencimiento"], type: "number", min: 1 },
    { key: "recurrenceType", headers: ["Recurrence Type", "Type de récurrence", "Tipo de recurrencia", "Schedule Recurrence Type", "Type de Récurrence", "Tipo de Recurrencia"], required: true },
    { key: "recurrenceBasedOn", headers: ["Recurrence Based On", "Récurrence basée sur", "Recurrencia basada en"], required: true },
    { key: "daysOfWeek", headers: ["Days Of Week", "Jours de la semaine", "Días de la semana"] },
    { key: "id", headers: ["ID"], type: "number" },
    { key: "title", headers: ["Title", "Titre", "Título"], required: true },
    { key: "description", headers: ["Description", "Descripción"] },
    { key: "estimatedDuration", headers: ["Estimated Hours", "Heures estimées", "Horas estimadas", "Estimated Duration", "Duración estimada"], type: "number" },
    { key: "priority", headers: ["Priority", "Priorité", "Prioridad"] },
    { key: "category", headers: ["Category", "Catégorie", "Categoría"] },
    { key: "assignedToEmails", headers: ["Assigned To", "Assigné à", "Asignado a"] },
    { key: "primaryUserEmail", headers: ["Primary Worker", "Travailleur principal", "Trabajador principal", "Primary User", "Travailleur Principal", "Usuario principal"] },
    { key: "assetName", headers: ["Asset Name", "Nom de l'équipement", "Nombre del activo", "Nom de l'Equipement"] },
    { key: "locationName", headers: ["Location Name", "Nom de l'emplacement", "Ubicación", "Nom de l'Emplacement"] },
    { key: "teamName", headers: ["Team Name", "Nom de l'équipe", "Nombre del equipo", "Nom de l'Equipe"] },
    { key: "customersNames", headers: ["Contractors", "Prestataires", "Contratistas"] },
    { key: "requiredSignature", headers: ["Requires Signature", "Nécessite une signature", "Requiere firma", "Necessite une signature"] },
  ],
} satisfies Record<string, ImportColumn[]>;

export const normalizeHeader = (header: string): string =>
  header
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’]/g, "'")
    .replace(/[\s_]+/g, " ")
    .trim()
    .toLowerCase();

/** The column a CSV header stands for when the caller gives no mapping. */
export function matchHeader(columns: ImportColumn[], header: string): string | null {
  const wanted = normalizeHeader(header);
  const found = columns.find((c) => [c.key, ...c.headers].some((h) => normalizeHeader(h) === wanted));
  return found?.key ?? null;
}
