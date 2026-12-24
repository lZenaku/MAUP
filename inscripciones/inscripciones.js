import { affiliations, trainingOptions, surveyFields, monthLabel, dayLabel, element, normalizePhone } from "./campos.js";

const byId = id => document.getElementById(id);
const form = byId("enrollment");
const loadStatus = byId("load-status");
const formStatus = byId("form-status");
const retry = byId("retry-campaign");
const next = byId("next-step");
const back = byId("back-step");
const submit = byId("submit-enrollment");
const steps = [...form.querySelectorAll("[data-step]")];
const stepLabels = {personal:"Datos", survey:"Encuesta", route:"Ruta", training:"Capacitación"};
let campaign;
let submission;
let step = "personal";
let busy = false;

async function rpc(name, payload) {
  const { projectUrl, publishableKey } = window.MAUP_AUTH;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(projectUrl + "/rest/v1/rpc/" + name, {
      method: "POST", headers: {apikey: publishableKey, "Content-Type":"application/json"},
      body: JSON.stringify(payload), signal: controller.signal, cache: "no-store",
    });
    if (!response.ok) throw new Error("Solicitud no disponible");
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function options(id, labels, placeholder) {
  byId(id).replaceChildren(new Option(placeholder, ""), ...Object.entries(labels).map(([value,label])=>new Option(label,value)));
}
options("affiliation", affiliations, "Selecciona una opción");
options("training", trainingOptions, "Selecciona tu asistencia");

function buildSurvey() {
  const questions = surveyFields.map(field => {
    if (!field.scale && !field.options) {
      const label = element("label",field.label,"field question");
      const input = element("input");
      input.name = field.id;
      input.maxLength = 600;
      input.required = true;
      label.append(input);
      return label;
    }
    const group = element("fieldset",undefined,"question");
    group.dataset.surveyGroup = field.id;
    group.append(element("legend",field.label));
    if (field.multiple) group.append(element("p","Puedes marcar varias opciones.","hint"));
    const choices = element("div",undefined,field.scale ? "scale" : "choices");
    if (field.scale) {
      choices.append(element("p","1 = Totalmente en desacuerdo · 5 = Totalmente de acuerdo","hint"));
    }
    const values = field.scale ? ["1", "2", "3", "4", "5"] : [...field.options, ...(field.other ? ["Otro"] : [])];
    values.forEach((value,index)=>{
      const label = element("label",undefined,"choice");
      const input = element("input");
      input.name = field.id;
      input.type = field.multiple ? "checkbox" : "radio";
      input.value = value;
      input.required = index === 0 && !field.multiple;
      label.append(input, document.createTextNode(value));
      choices.append(label);
    });
    group.append(choices);
    if (field.other) {
      const label = element("label","Especifica la otra opción","field");
      const input = element("input");
      input.name = field.id + "_other";
      input.maxLength = 115;
      label.append(input);
      group.append(label);
      label.hidden = true;
      input.disabled = true;
      function updateOther() {
        const selected = group.querySelector('input[value="Otro"]').checked;
        label.hidden = !selected;
        input.disabled = !selected;
        input.required = selected;
      }
      group.addEventListener("change", updateOther);
    }
    return group;
  });
  byId("survey-fields").replaceChildren(...questions);
}
buildSurvey();

function renderRoutes(routes) {
  const selected = form.querySelector('input[name="route_id"]:checked')?.value;
  const fields = routes.map(route => {
    const label = element("label",undefined,"route");
    const header = element("span",undefined,"route-title");
    const input = element("input");
    input.type = "radio";
    input.name = "route_id";
    input.value = route.id;
    input.required = true;
    input.disabled = !route.available;
    input.checked = selected === route.id && route.available;
    header.append(input, element("strong","Ruta "+route.id+" · "+route.name));
    label.append(header);
    if (!route.available) label.append(element("span","Sin cupo","pill"));
    label.append(
      element("span",dayLabel(route.date)+" · "+route.start+"–"+route.end,"route-time"),
      element("span","Punto de reunión: "+route.meeting),
      element("span",route.description,"pre-line"),
      element("span","Responsables: "+route.leaders.map(leader=>leader.name+(leader.phone ? " ("+leader.phone+")" : "")).join(" · "))
    );
    return label;
  });
  byId("route-options").replaceChildren(...fields);
}

function activeSteps() {
  return steps.filter(node=>node.dataset.step !== "survey" || form.elements.survey.value === "si");
}

function message(text, error = false) {
  formStatus.textContent = text;
  formStatus.hidden = !text;
  formStatus.classList.toggle("error", error);
}

function showStep(id, focus = true) {
  step = id;
  const active = activeSteps();
  steps.forEach(node=>{ node.hidden = node.dataset.step !== id; });
  byId("enrollment-progress").replaceChildren(...active.map((node,index)=>{
    const item = element("span",(index+1)+". "+stepLabels[node.dataset.step]);
    if (id === node.dataset.step) item.setAttribute("aria-current","step");
    return item;
  }));
  back.hidden = id === active[0].dataset.step;
  next.hidden = id === "training";
  submit.hidden = id !== "training";
  message("");
  if (focus) {
    const heading = active.find(node=>node.dataset.step===id).querySelector("h2");
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:"start"});
  }
}

function showCampaignPeriod(campaign) {
  const month = campaign.month.slice(0,7);
  const label = monthLabel(campaign.month).replace(" de "," ");
  byId("campaign-month").textContent = "MAUP – "+label[0].toLocaleUpperCase("es-PE")+label.slice(1);

  const dates = [...new Set([campaign.training.date,...campaign.routes.map(route=>route.date)])].sort();
  const labels = dates.map(date=>{
    const day = dayLabel(date).replace(",","");
    if (date.slice(0,7) === month) return day.split(" de ")[0];
    return date.slice(0,4) === month.slice(0,4) ? day : day+" de "+date.slice(0,4);
  });
  const days = new Intl.ListFormat("es-PE",{type:"conjunction"}).format(labels);
  byId("campaign-dates").textContent = days[0].toLocaleUpperCase("es-PE")+days.slice(1);
  byId("campaign-period").hidden = false;
}

async function loadCampaign() {
  retry.hidden = true;
  loadStatus.hidden = false;
  form.hidden = true;
  byId("campaign-period").hidden = true;
  loadStatus.textContent = "Consultando las inscripciones…";
  try {
    campaign = await rpc("maup_open_enrollment",{});
    if (!campaign) {
      loadStatus.textContent = "Las inscripciones están cerradas. Cuando el equipo publique una convocatoria, podrás inscribirte aquí.";
      return;
    }
    submission = crypto.randomUUID();
    byId("privacy-notice").textContent = campaign.privacy_notice;
    const training = campaign.training;
    byId("training-schedule").textContent = dayLabel(training.date)+" · "+training.start+"–"+training.end+" · "+training.place;
    renderRoutes(campaign.routes);
    showCampaignPeriod(campaign);
    loadStatus.hidden = true;
    form.hidden = false;
    showStep("personal",false);
  } catch {
    loadStatus.textContent = "No pudimos cargar la convocatoria. Revisa tu conexión e inténtalo de nuevo.";
    retry.hidden = false;
  }
}

function validate(id) {
  const node = steps.find(node=>node.dataset.step===id);
  if (id === "route" && !node.querySelector('input[name="route_id"]:not(:disabled)')) {
    message("Las rutas de esta convocatoria están sin cupo.",true);
    return false;
  }
  if (id === "survey") {
    for (const field of surveyFields.filter(field=>field.multiple)) {
      const group = node.querySelector('[data-survey-group="'+field.id+'"]');
      group.querySelector('[type="checkbox"]').setCustomValidity(group.querySelector('[type="checkbox"]:checked') ? "" : "Marca al menos una opción.");
    }
  }
  for (const control of node.querySelectorAll("input, select, textarea")) {
    if (control.disabled) continue;
    if (["text","textarea"].includes(control.type)) {
      control.setCustomValidity(control.value.trim() ? "" : "Completa este campo.");
    }
    if (control.name === "phone") {
      control.setCustomValidity(/^\+?[0-9]{7,15}$/.test(normalizePhone(control.value)) ? "" : "Escribe un número de teléfono válido.");
    }
    if (!control.reportValidity()) return false;
  }
  return true;
}

function surveyAnswers(data) {
  return Object.fromEntries(surveyFields.map(field=>{
    let values = data.getAll(field.id).map(value=>value === "Otro" ? "Otro: "+data.get(field.id+"_other").trim() : value.trim());
    if (field.scale) return [field.id,Number(values[0])];
    return [field.id,field.multiple ? values : values[0]];
  }));
}

form.elements.survey.forEach(input=>input.addEventListener("change",()=>showStep("personal",false)));
next.addEventListener("click",()=>{
  if (!validate(step)) return;
  const active = activeSteps();
  showStep(active[active.findIndex(node=>node.dataset.step===step)+1].dataset.step);
});
back.addEventListener("click",()=>{
  const active = activeSteps();
  const index = active.findIndex(node=>node.dataset.step===step);
  if (index>0) showStep(active[index-1].dataset.step);
});
retry.addEventListener("click",loadCampaign);

form.addEventListener("submit",async event=>{
  event.preventDefault();
  if (busy || !campaign) return;
  if (step !== "training") { next.click(); return; }
  const active = activeSteps();
  // Validar también pasos anteriores si se volvió a editar una respuesta.
  for (const node of active) {
    const shown = node.dataset.step === step;
    node.hidden = false;
    const valid = validate(node.dataset.step);
    if (!shown) node.hidden = true;
    if (!valid) {
      showStep(node.dataset.step);
      validate(node.dataset.step);
      return;
    }
  }
  const data = new FormData(form);
  const info = Object.fromEntries(["full_name","dni","affiliation","route_id","training","comment","survey"].map(key=>[key,data.get(key)?.trim()]));
  info.phone = normalizePhone(data.get("phone"));
  info.privacy_accepted = data.has("privacy_accepted");
  info.consent_authorized = data.has("consent_authorized");
  busy = true;
  submit.disabled = back.disabled = true;
  message("Enviando inscripción…");
  try {
    const result = await rpc("maup_submit_enrollment",{
      campaign:campaign.id, submission, info, survey:info.survey === "si" ? surveyAnswers(data) : null,
    });
    if (result === "received") {
      form.reset();
      form.hidden = true;
      byId("receipt").hidden = false;
      byId("receipt-title").focus();
    } else if (result === "full" || result === "unavailable") {
      const updated = await rpc("maup_open_enrollment",{});
      if (updated?.id === campaign.id) {
        renderRoutes(updated.routes);
        showStep("route");
        message("La ruta escogida ya no está disponible. Elige otra ruta.",true);
      } else {
        message("Esta convocatoria ya está cerrada.",true);
      }
    } else {
      message(result === "closed" ? "Esta convocatoria ya está cerrada." : "Revisa los datos antes de volver a enviar.",true);
    }
  } catch {
    message("No pudimos confirmar el envío. Puedes volver a intentarlo.",true);
  } finally {
    busy = false;
    submit.disabled = back.disabled = false;
  }
});
loadCampaign();
