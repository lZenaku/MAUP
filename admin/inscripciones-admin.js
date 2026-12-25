import { affiliations, trainingOptions, surveyFields, monthLabel, normalizePhone, element } from "../inscripciones/campos.js";

const byId = id => document.getElementById(id);
const picker = byId("campaign-picker");
const form = byId("campaign-form");
const routeFilter = byId("export-route");
const openButton = byId("open-campaign");
const closeButton = byId("close-campaign");
const deleteButton = byId("delete-campaign");
const saveButton = byId("save-campaign");
const registerExport = byId("export-registration");
const surveyExport = byId("export-survey");
const statuses = { draft:"Borrador", open:"Inscripciones abiertas", closed:"Inscripciones cerradas" };
const defaultRoutes = [
  {
    name: "Campus UNSA",
    meeting: "Puerta de Ingenierías de la Av. Independencia",
    start: "06:30",
    end: "09:45",
    description: "Empezamos en el área de Ingenierías y recorremos diferentes facultades. Luego nos trasladamos al área de Biomédicas (Av. Alcides Carrión).",
  },
  {
    name: "Vallecito",
    meeting: "Puente de Fierro (debajo del puente, por el Malecón Chili)",
    start: "06:00",
    end: "09:30",
    description: "Empezamos debajo del Puente de Fierro y seguimos el río Chili hasta el Malecón Bolognesi, frente a Plaza Vea.",
  },
  {
    name: "Av. Ejército – Parque Alto Selva Alegre",
    meeting: "Real Plaza, Av. Ejército",
    start: "06:00",
    end: "09:30",
    description: "Recorremos la Av. Ejército, cruzamos el Puente Grau y seguimos hasta el Parque Alto Selva Alegre.",
  },
  {
    name: "Plaza de Armas – Av. Goyeneche",
    meeting: "Paradero de la calle Paucarpata con la Av. Independencia",
    start: "06:00",
    end: "09:30",
    description: "Empezamos en la Av. Goyeneche, a la altura de la calle Mollendo, y seguimos hasta la calle Moquegua. Desde allí nos desplazamos a la Plaza de Armas de Arequipa.",
  },
];
const defaultTraining = {
  start: "09:45",
  end: "11:00",
  place: "Escuela de Biología, área de biomédicas de la UNSA (Av. Daniel Alcides Carrión)",
};
const exportDate = new Intl.DateTimeFormat("es-PE", {
  dateStyle:"short", timeStyle:"medium", timeZone:"America/Lima"
});
let client;
let campaigns = [];
let monitors = [];
let current = null;
let saving = false;
let downloading = false;

function status(id,text,error = false) {
  const node = byId(id);
  node.textContent = text;
  node.hidden = !text;
  node.classList.toggle("error",error);
}

function field(label,name,{type="text",value="",maxLength,max,min}={}) {
  const wrapper = element("label",label,"field");
  const control = element(type === "textarea" ? "textarea" : "input");
  if (type === "textarea") control.rows = 2;
  else control.type = type;
  control.name = name;
  control.value = value ?? "";
  if (maxLength) control.maxLength = maxLength;
  if (min !== undefined) control.min = min;
  if (max !== undefined) control.max = max;
  wrapper.append(control);
  return wrapper;
}

function checkbox(label,name,value) {
  const wrapper = element("label",undefined,"choice");
  const input = element("input");
  input.name = name;
  input.type = "checkbox";
  input.checked = value;
  wrapper.append(input,document.createTextNode(label));
  return wrapper;
}

function slot(container, data, placeName, label) {
  container.append(
    field("Fecha","date",{type:"date",value:data.date}),
    field("Hora de inicio","start",{type:"time",value:data.start}),
    field("Hora de fin","end",{type:"time",value:data.end}),
    field(label,placeName,{value:data[placeName],maxLength:500}),
  );
}

function get(area,name) {
  return area.querySelector('[name="'+name+'"]');
}

function slotData(area,placeName) {
  return Object.fromEntries(["date","start","end",placeName].map(name=>[name,get(area,name).value.trim()]));
}

function addLeader(list, data = {}) {
  const row = element("div",undefined,"leader-row");
  const label = element("label","Responsable","field");
  const select = element("select");
  select.name = "monitor_id";
  const options = monitors.map(monitor=>new Option(monitor.name,monitor.id));
  if (data.monitor_id && !monitors.some(monitor=>monitor.id===data.monitor_id)) {
    options.push(new Option(data.name+" (retirado del catálogo)",data.monitor_id));
  }
  select.replaceChildren(new Option("Selecciona un monitor",""),...options);
  select.value = data.monitor_id || "";
  label.append(select);
  const remove = element("button","Quitar","button ghost");
  remove.type = "button";
  remove.setAttribute("aria-label","Quitar responsable");
  remove.addEventListener("click",()=>row.remove());
  row.append(label,field("Celular","leader_phone",{type:"tel",value:data.phone,maxLength:24}),remove,
    checkbox("Tengo autorización para mostrar este teléfono","show_phone",Boolean(data.show_phone)));
  list.append(row);
}

function routeEditor(name,index,data = {}) {
  const id = String(index+1);
  const section = element("details",undefined,"route-editor");
  section.dataset.routeEditor = id;
  const summary = element("summary","Ruta "+id+" · "+(data.name || name));
  const grid = element("div",undefined,"field-grid");
  const title = field("Nombre de la ruta","route_name",{value:data.name || name,maxLength:140});
  get(title,"route_name").addEventListener("input",event=>{
    summary.textContent = "Ruta "+id+" · "+(event.target.value.trim() || name);
  });
  grid.append(title,field("Cupos (0 para marcar sin cupo, vacío para ilimitados)","capacity",{type:"number",value:data.capacity,min:0,max:9999}));
  slot(grid,data,"meeting","Punto de reunión");
  grid.append(field("Descripción del recorrido","description",{type:"textarea",value:data.description,maxLength:1000}));
  const leaders = element("div",undefined,"leader-list");
  (data.leaders?.length ? data.leaders : [{}]).forEach(leader=>addLeader(leaders,leader));
  const add = element("button","Añadir responsable","button ghost");
  add.type = "button";
  add.addEventListener("click",()=>{
    if (leaders.children.length < 5) addLeader(leaders);
  });
  section.append(summary,checkbox("Aceptar inscripciones en esta ruta","enabled",data.enabled ?? true),grid,leaders,add);
  return section;
}

const privacyContact = "[correo de contacto]";
const privacyRetention = "[plazo de conservación]";
const defaultPrivacyNotice = "PAU Arequipa usará tu nombre, DNI, teléfono y demás datos de inscripción para organizar el monitoreo y la capacitación, coordinar con los participantes y tramitar permisos de ingreso cuando corresponda. El equipo autorizado del PAU Arequipa puede consultar la planilla de inscripción. Tus respuestas a la encuesta voluntaria se guardan por separado, sin tu nombre, DNI ni teléfono.\n\nPuedes solicitar acceso, rectificación, eliminación u oposición al uso de tus datos escribiendo a "+privacyContact+". Conservaremos los datos de inscripción durante "+privacyRetention+".";

function incompletePrivacyNotice(notice) {
  return !notice?.trim() || notice.includes(privacyContact) || notice.includes(privacyRetention);
}

function loadEditor(campaign) {
  current = campaign;
  picker.value = campaign?.id || "";
  form.elements.month.disabled = Boolean(campaign);
  form.elements.month.value = campaign?.month.slice(0,7) || "";
  const publishedNotice = campaigns.find(item=>item.status !== "draft" && !incompletePrivacyNotice(item.privacy_notice))?.privacy_notice;
  form.elements.privacy_notice.value = campaign?.privacy_notice || publishedNotice || defaultPrivacyNotice;
  const routeEditors = byId("route-editors");
  routeEditors.replaceChildren(...defaultRoutes.map((route,index)=>{
    const saved = campaign?.routes?.find(item=>item.id===String(index+1));
    const data = campaign ? saved || {enabled:false} : route;
    return routeEditor(route.name,index,data);
  }));
  const training = byId("training-editor");
  training.replaceChildren();
  slot(training,campaign?.training ?? defaultTraining,"place","Lugar de capacitación");
  const state = campaign?.status || "draft";
  if (state === "draft") {
    const campusDate = get(routeEditors.firstElementChild,"date");
    const trainingDate = get(training,"date");
    let previousCampusDate = campusDate.value;
    campusDate.addEventListener("change",()=>{
      if (!trainingDate.value || trainingDate.value === previousCampusDate) {
        trainingDate.value = campusDate.value;
      }
      previousCampusDate = campusDate.value;
    });
  }
  byId("campaign-status").textContent = statuses[state];
  byId("campaign-status").dataset.state = state;
  saveButton.textContent = state === "draft" ? "Guardar borrador" : "Guardar cambios";
  openButton.hidden = state === "open";
  closeButton.hidden = state !== "open";
  deleteButton.hidden = !campaign;
  byId("enrollment-downloads").hidden = !campaign;
  routeFilter.replaceChildren(new Option("Todas las rutas",""));
  if (campaign) {
    for (const route of campaign.routes) routeFilter.add(new Option("Ruta "+route.id+" · "+route.name,route.id));
    updateCount();
  }
  status("campaign-message","");
  status("export-message","");
}

function renderPicker() {
  picker.replaceChildren(new Option("Nueva convocatoria",""),...campaigns.map(c=>new Option(monthLabel(c.month),c.id)));
}

function invalid(control,message) {
  const details = control.closest("details");
  if (details) details.open = true;
  status("campaign-message",message,true);
  control.focus();
  return null;
}

function validSlot(area,placeName) {
  const data = slotData(area,placeName);
  for (const [key,value] of Object.entries(data)) {
    if (!value) return invalid(get(area,key),"Completa la fecha, el horario y el lugar.");
  }
  if (data.end <= data.start) return invalid(get(area,"end"),"La hora de fin debe ser posterior a la hora de inicio.");
  return data;
}

function collect(state) {
  const month = current?.month.slice(0,7) || form.elements.month.value.trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return invalid(form.elements.month,"Selecciona el mes de la convocatoria.");
  const privacy = form.elements.privacy_notice.value.trim();
  const publishing = state === "open";
  if (publishing && incompletePrivacyNotice(privacy)) {
    return invalid(form.elements.privacy_notice,"Completa el aviso de privacidad con el correo de contacto y el plazo de conservación de datos.");
  }
  const routes = [];
  const areas = [...byId("route-editors").querySelectorAll("[data-route-editor]")];
  for (const area of areas) {
    const enabled = get(area,"enabled").checked;
    const active = publishing && enabled;
    const name = get(area,"route_name").value.trim();
    const description = get(area,"description").value.trim();
    const capacityField = get(area,"capacity");
    const capacity = capacityField.value === "" ? null : Number(capacityField.value);
    const time = active ? validSlot(area,"meeting") : slotData(area,"meeting");
    if (!time) return null;
    if (active && !name) return invalid(get(area,"route_name"),"Escribe el nombre de la ruta.");
    if (active && !description) return invalid(get(area,"description"),"Describe el recorrido de la ruta.");
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 0 || capacity > 9999)) {
      return invalid(capacityField,"Introduce un cupo entre 0 y 9999 o deja el campo vacío.");
    }
    const leaders = [];
    const rows = [...area.querySelectorAll(".leader-row")];
    if (active && !rows.length) return invalid(area.querySelector("button"),"Añade un responsable a esta ruta.");
    for (const row of rows) {
      const control = get(row,"monitor_id");
      const monitor = monitors.find(candidate=>candidate.id===control.value);
      const phoneField = get(row,"leader_phone");
      const phone = normalizePhone(phoneField.value);
      if (active && !monitor) return invalid(control,"Selecciona un responsable de la lista de monitores.");
      if (active && leaders.some(leader=>leader.monitor_id===monitor.id)) return invalid(control,"El monitor ya figura como responsable de esta ruta.");
      if (active && !/^\+?[0-9]{7,15}$/.test(phone)) return invalid(phoneField,"Escribe un celular válido para el responsable.");
      if (control.value || phone) leaders.push({
        monitor_id:control.value,
        name:monitor?.name || control.selectedOptions[0]?.textContent.replace(" (retirado del catálogo)","") || "",
        phone, show_phone:get(row,"show_phone").checked,
      });
    }
    routes.push({ id:area.dataset.routeEditor, name, enabled, description, capacity, ...time, leaders });
  }
  if (publishing && !routes.some(route=>route.enabled)) {
    return invalid(get(areas[0],"enabled"),"Habilita al menos una ruta para abrir las inscripciones.");
  }
  const trainingArea = byId("training-editor");
  const training = publishing ? validSlot(trainingArea,"place") : slotData(trainingArea,"place");
  if (!training) return null;
  return { month:month+"-01", status:state, privacy_notice:privacy, routes, training };
}

function syncActionButtons() {
  picker.disabled = saveButton.disabled = openButton.disabled = closeButton.disabled = saving;
  deleteButton.disabled = registerExport.disabled = surveyExport.disabled = saving || downloading;
}

async function saveCampaign(state, closing = false) {
  if (saving) return;
  const payload = closing ? {status:"closed"} : collect(state);
  if (!payload) return;
  saving = true;
  syncActionButtons();
  status("campaign-message","Guardando convocatoria…");
  try {
    const query = client.from("maup_enrollment_campaigns");
    const request = current
      ? query.update(payload).eq("id",current.id).eq("updated_at",current.updated_at).select().maybeSingle()
      : query.insert(payload).select().single();
    const {data,error} = await request;
    if (error) throw error;
    if (!data) {
      status("campaign-message","La convocatoria cambió en otra sesión. Recarga la página antes de volver a editarla.",true);
      return;
    }
    campaigns = [...campaigns.filter(item=>item.id!==data.id),data].sort((a,b)=>b.month.localeCompare(a.month));
    renderPicker();
    loadEditor(data);
    status("campaign-message",state === "open" ? "Inscripciones abiertas. Ya puedes compartir el formulario." :
      closing ? "Inscripciones cerradas. La planilla sigue disponible." : "Cambios guardados.");
  } catch(error) {
    let text = "No se pudieron guardar los cambios. Revisa los datos e inténtalo nuevamente.";
    if (error?.code === "23505") text = error.message?.includes("one_open")
      ? "Ya hay otra convocatoria abierta. Ciérrala antes de abrir esta."
      : "Ya existe una convocatoria para ese mes. Selecciónala para editarla.";
    status("campaign-message",text,true);
  } finally {
    saving = false;
    syncActionButtons();
  }
}

async function deleteCampaign() {
  if (!current || saving || downloading) return;
  const campaign = current;
  const month = monthLabel(campaign.month);
  if (!confirm("¿Eliminar la convocatoria de "+month+"? También se eliminarán sus inscripciones y respuestas a la encuesta. Esta acción es definitiva.")) return;

  saving = true;
  syncActionButtons();
  status("campaign-message","Eliminando convocatoria…");
  try {
    const {data,error} = await client.from("maup_enrollment_campaigns").delete()
      .eq("id",campaign.id).eq("updated_at",campaign.updated_at).select("id").maybeSingle();
    if (error) throw error;
    if (!data) {
      status("campaign-message","La convocatoria cambió o ya fue eliminada en otra sesión. Recarga la página para actualizar la lista.",true);
      return;
    }
    campaigns = campaigns.filter(item=>item.id!==campaign.id);
    renderPicker();
    loadEditor(campaigns.find(item=>item.status==="open") || campaigns[0] || null);
    status("campaign-message","Convocatoria de "+month+" eliminada.");
  } catch {
    status("campaign-message","No se pudo eliminar la convocatoria. Vuelve a intentar.",true);
  } finally {
    saving = false;
    syncActionButtons();
  }
}

async function updateCount() {
  const campaign = current;
  if (!campaign) return;
  byId("registration-count").textContent = "Consultando inscritos…";
  const {count,error} = await client.from("maup_enrollments").select("id",{count:"exact",head:true}).eq("campaign_id",campaign.id);
  if (current?.id === campaign.id) {
    byId("registration-count").textContent = error || !Number.isInteger(count)
      ? "El total no está disponible."
      : count === 1 ? "1 persona inscrita" : count+" personas inscritas";
  }
}

async function allRows(campaign, survey, route) {
  const table = survey ? "maup_enrollment_surveys" : "maup_enrollments";
  const columns = survey ? "id,answers" : "id,registered_at,full_name,dni,phone,affiliation,route_id,route_name,training,comment";
  const rows = [];
  const pageSize = 500;
  for (let offset = 0;; offset += pageSize) {
    let query = client.from(table).select(columns).eq("campaign_id",campaign.id);
    if (!survey) {
      query = query.order("registered_at");
      if (route) query = query.eq("route_id",route);
    }
    const {data,error} = await query.order("id").range(offset,offset+pageSize-1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

async function download(survey) {
  if (!current || saving || downloading) return;
  const campaign = current;
  const route = survey ? "" : routeFilter.value;
  downloading = true;
  syncActionButtons();
  status("export-message","Preparando archivo…");
  try {
    if (!window.XLSX) throw new Error("Excel no disponible");
    const data = await allRows(campaign,survey,route);
    const headers = survey ? surveyFields.map(field=>field.label)
      : ["Fecha y hora de inscripción (Lima)","Nombre y apellidos","DNI","Teléfono","Participación","Ruta","Nombre de la ruta","Capacitación","Comentarios"];
    const rows = survey
      ? data.map(({answers})=>surveyFields.map(field=>Array.isArray(answers[field.id]) ? answers[field.id].join(" / ") : answers[field.id]))
      : data.map(row=>[exportDate.format(new Date(row.registered_at)),row.full_name,row.dni,row.phone,
        affiliations[row.affiliation],row.route_id,row.route_name,trainingOptions[row.training],row.comment]);
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([headers,...rows]);
    sheet["!cols"] = (survey ? headers.map(()=>36) : [24,32,13,19,25,9,31,36,45]).map(wch=>({wch}));
    sheet["!autofilter"] = {ref:sheet["!ref"]};
    XLSX.utils.book_append_sheet(book,sheet,survey ? "Encuesta" : "Inscritos");
    XLSX.writeFile(book,"MAUP_"+(survey ? "encuesta" : "inscritos")+ "_"+ campaign.month.slice(0,7)+(route ? "_ruta-"+route : "")+".xlsx");
    status("export-message",data.length ? "Archivo descargado." : "Archivo descargado. Todavía no hay registros para esta selección.");
  } catch {
    status("export-message","No se pudo descargar el archivo. Vuelve a intentar.",true);
  } finally {
    downloading = false;
    syncActionButtons();
  }
}

function showDenied(message) {
  byId("management").hidden = true;
  byId("access-status").hidden = false;
  byId("access-message").textContent = message;
  byId("enter-admin").hidden = false;
}

form.addEventListener("submit",event=>{
  event.preventDefault();
  saveCampaign(current?.status || "draft");
});
openButton.addEventListener("click",()=>saveCampaign("open"));
closeButton.addEventListener("click",()=>{
  if (confirm("¿Cerrar las inscripciones de esta convocatoria?")) saveCampaign("closed",true);
});
deleteButton.addEventListener("click",deleteCampaign);
picker.addEventListener("change",()=>loadEditor(campaigns.find(c=>c.id===picker.value) || null));
registerExport.addEventListener("click",()=>download(false));
surveyExport.addEventListener("click",()=>download(true));

async function initialize() {
  try {
    const {projectUrl,publishableKey} = window.MAUP_AUTH;
    client = window.supabase.createClient(projectUrl,publishableKey,{
      auth:{detectSessionInUrl:false,storage:sessionStorage,storageKey:"maup-admin-auth"},
    });
    client.auth.onAuthStateChange(event=>{
      if (event === "SIGNED_OUT") showDenied("Inicia sesión en Administración para gestionar las inscripciones.");
    });
    const {data} = await client.auth.getUser();
    if (data?.user?.app_metadata?.maup_role !== "admin") {
      showDenied("Inicia sesión en Administración para gestionar las inscripciones.");
      return;
    }
    const [saved, catalog] = await Promise.all([
      client.from("maup_enrollment_campaigns").select().order("month",{ascending:false}),
      client.from("maup_monitors").select("id,name").order("name"),
    ]);
    if (saved.error || catalog.error) throw new Error("No se pudo cargar la configuración");
    campaigns = saved.data;
    monitors = catalog.data.sort((a,b)=>a.name.localeCompare(b.name,"es-PE"));
    renderPicker();
    loadEditor(campaigns.find(c=>c.status==="open") || campaigns[0] || null);
    byId("access-status").hidden = true;
    byId("management").hidden = false;
  } catch {
    showDenied("No se pudo cargar el administrador de inscripciones. Revisa tu conexión.");
  }
}
initialize();
