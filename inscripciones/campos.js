export const affiliations = {
  nuevo: "Soy voluntario nuevo",
  pau: "Ya soy voluntario del PAU Arequipa",
  rua: "Soy voluntario del RUA",
};

export const trainingOptions = {
  ira: "Iré a la capacitación",
  siguiente: "Esta vez no puedo, pero iré a la siguiente",
  hecha: "Ya hice la capacitación",
};

export const surveyFields = [
  { id: "age", label: "Edad", options: ["12–17", "18–24", "25–34", "35–44", "45–54", "55 o más"], other: true },
  { id: "gender", label: "Género", options: ["Mujer", "Varón", "Prefiero no decirlo"] },
  { id: "district", label: "Distrito de residencia" },
  { id: "occupation", label: "¿Estudiante, profesión u oficio?" },
  { id: "q1", label: "1. En una semana típica, ¿con qué frecuencia observas aves en tu entorno (casa, colegio, parque o calle)?", options: ["Nunca", "1 o 2 días", "3 o 4 días", "5 o 6 días", "Todos los días"] },
  { id: "q2", label: "2. Sentirme cerca de la naturaleza en la ciudad es importante para mi bienestar.", scale: true },
  { id: "q3", label: "3. Las aves urbanas me motivan a aprender sobre la naturaleza, por ejemplo, a reconocer especies o entender sus hábitos.", scale: true },
  { id: "q4", label: "4. Suelo detenerme a mirar o escuchar aves cuando las encuentro.", scale: true },
  { id: "q5", label: "5. Ver o escuchar aves en la ciudad mejora mi estado de ánimo.", scale: true },
  { id: "q6", label: "6. Las aves forman parte de la identidad del paisaje de Arequipa.", scale: true },
  { id: "q7", label: "7. Algunas aves urbanas generan molestias importantes (ruido, suciedad o daños).", scale: true },
  { id: "q8", label: "8. Las aves cumplen funciones importantes en la ciudad, como el control de insectos y la dispersión de semillas.", scale: true },
  { id: "q9", label: "9. La presencia de aves en la ciudad mejora mi experiencia del lugar.", scale: true },
  { id: "q10", label: "10. ¿Cuál crees que es la principal amenaza para las aves urbanas?" },
  { id: "q11", label: "11. ¿Qué tanto dirías que conoces sobre las aves urbanas de Arequipa?", options: ["Nada", "Poco", "Regular", "Mucho", "Experto"] },
  { id: "q12", label: "12. ¿Qué aves reconoces como aves urbanas comunes en Arequipa?", multiple: true, options: ["Petirrojo", "Tanka o tankita", "Papagayo", "Chiguanco", "Ganso", "Tortolita", "Paloma", "Cuervo", "Huaco", "Canario"] },
  { id: "q13", label: "13. ¿Qué te motiva a participar en una estación biológica?", multiple: true, other: true, options: ["Aprender", "Contribuir a la conservación", "Bienestar personal", "Actividad familiar", "Comunitaria", "Fotografía", "Arte", "Ciencia ciudadana"] },
  { id: "q14", label: "14. ¿Qué acciones estarías dispuesto a realizar este año para apoyar a las aves urbanas?", multiple: true, other: true, options: ["Plantar arbustos o árboles nativos", "Mantener bebederos o jardines amigables", "Reportar mis observaciones (eBird/MAUP)", "Participar en salidas para ver aves", "Difundir educación ambiental", "No tengo tiempo", "Monitoreo"] },
];

const monthFormat = new Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric", timeZone: "America/Lima" });
const dateFormat = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Lima" });
const calendarDate = value => new Date(value + "T12:00:00-05:00");
export const monthLabel = month => monthFormat.format(calendarDate(month));
export const dayLabel = date => dateFormat.format(calendarDate(date));

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function normalizePhone(value) {
  return value.trim().replace(/[\s()-]/g, "");
}
