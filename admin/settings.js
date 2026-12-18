"use strict";

function bindMaupSettings(client) {
  const monitorForm = document.getElementById("monitor-form");
  const monitorControls = document.getElementById("monitor-controls");
  const monitorInput = document.getElementById("monitor-name");
  const monitorList = document.getElementById("monitor-list");
  const monitorMessage = document.getElementById("monitor-message");
  const reloadMonitors = document.getElementById("reload-monitors");
  const stationForm = document.getElementById("station-form");
  const stationControls = document.getElementById("station-controls");
  const sampleMinutes = document.getElementById("sample-minutes");
  const stationTimes = document.getElementById("station-times");
  const stationMessage = document.getElementById("station-message");
  const reloadStation = document.getElementById("reload-station");
  const saveInterval = stationForm.querySelector('button[type="submit"]');
  const intervals = new Set([5, 10, 15, 30, 60]);
  const collator = new Intl.Collator("es-PE");

  let session;
  let savedInterval;

  function setMonitorBusy(busy) {
    monitorControls.disabled = busy;
    for (const button of monitorList.querySelectorAll("button")) button.disabled = busy;
  }

  function renderMonitors(rows) {
    rows.sort((a, b) => collator.compare(a.name, b.name));
    monitorList.replaceChildren(...rows.map(({ id, name }) => {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = name;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "remove-monitor";
      button.textContent = "Retirar";
      button.setAttribute("aria-label", "Retirar a " + name);
      button.addEventListener("click", () => {
        if (!session || monitorControls.disabled) return;
        if (!confirm("¿Retirar a " + name + " de la lista de monitores?")) return;
        editMonitors(client.from("maup_monitors").delete().eq("id", id).select("id").single(), "Monitor retirado.");
      });
      li.append(label, button);
      return li;
    }));
  }

  async function loadMonitors(signal, notice = "") {
    setMonitorBusy(true);
    reloadMonitors.hidden = true;
    announce(monitorMessage, "Cargando monitores…");
    try {
      const { data, error } = await client.from("maup_monitors").select("id, name").abortSignal(signal);
      if (signal.aborted) return false;
      if (error) throw error;
      renderMonitors(data);
      announce(monitorMessage, [notice, data.length ? "" : "La lista de monitores está vacía."].filter(Boolean).join(" "));
      setMonitorBusy(false);
      return true;
    } catch {
      if (signal.aborted) return false;
      announce(monitorMessage, [notice, "No se pudo cargar la lista de monitores."].filter(Boolean).join(" "), true);
      reloadMonitors.hidden = false;
      return false;
    }
  }

  async function editMonitors(query, notice) {
    const { signal } = session;
    setMonitorBusy(true);
    announce(monitorMessage, "Guardando cambios…");
    try {
      const { error } = await query.abortSignal(signal);
      if (signal.aborted) return;
      if (error) throw error;
      monitorForm.reset();
      const loaded = await loadMonitors(signal, notice);
      if (loaded) monitorInput.focus();
    } catch (error) {
      if (signal.aborted) return;
      const message = error?.code === "23505"
        ? "Ese nombre ya está en la lista."
        : "No se pudo actualizar la lista de monitores.";
      announce(monitorMessage, message, true);
      setMonitorBusy(false);
    }
  }

  monitorForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!session || monitorControls.disabled) return;
    const name = monitorInput.value.trim().replace(/\s+/g, " ");
    if (!name) {
      announce(monitorMessage, "Escribe el nombre del monitor.", true);
      monitorInput.focus();
      return;
    }
    editMonitors(client.from("maup_monitors").insert({ name }), "Monitor añadido.");
  });

  function showSchedule() {
    const minutes = Number(sampleMinutes.value);
    const schedule = intervals.has(minutes)
      ? Array.from({ length: 60 / minutes }, (_, index) => "XX:" + String(index * minutes).padStart(2, "0"))
      : [];
    stationTimes.textContent = schedule.join(" · ");
    saveInterval.disabled = !schedule.length || minutes === savedInterval;
  }

  async function loadStation(signal, notice = "") {
    stationControls.disabled = true;
    reloadStation.hidden = true;
    announce(stationMessage, "Cargando configuración…");
    try {
      const { data, error } = await client.from("maup_station_settings")
        .select("sample_minutes").eq("id", 1).abortSignal(signal).single();
      if (signal.aborted) return;
      if (error || !intervals.has(data?.sample_minutes)) throw error || new Error("Intervalo inválido");
      savedInterval = data.sample_minutes;
      sampleMinutes.value = String(savedInterval);
      showSchedule();
      stationControls.disabled = false;
      announce(stationMessage, notice);
    } catch {
      if (signal.aborted) return;
      announce(stationMessage, "No se pudo cargar la configuración de la estación.", true);
      reloadStation.hidden = false;
    }
  }

  sampleMinutes.addEventListener("change", showSchedule);
  stationForm.addEventListener("submit", async event => {
    event.preventDefault();
    const minutes = Number(sampleMinutes.value);
    if (!session || stationControls.disabled || saveInterval.disabled || !intervals.has(minutes)) return;
    const { signal } = session;
    stationControls.disabled = true;
    announce(stationMessage, "Guardando intervalo…");
    try {
      const { data, error } = await client.from("maup_station_settings")
        .update({ sample_minutes: minutes })
        .eq("id", 1).eq("sample_minutes", savedInterval)
        .select("sample_minutes").abortSignal(signal).maybeSingle();
      if (signal.aborted) return;
      if (error) throw error;
      if (!data) {
        await loadStation(signal, "La configuración se actualizó desde otra sesión. Revisa el intervalo guardado.");
        return;
      }
      savedInterval = data.sample_minutes;
      sampleMinutes.value = String(savedInterval);
      showSchedule();
      announce(stationMessage, "Intervalo guardado en MAUP.");
    } catch {
      if (signal.aborted) return;
      announce(stationMessage, "No se pudo guardar el intervalo. Vuelve a intentar.", true);
    } finally {
      if (!signal.aborted && reloadStation.hidden) stationControls.disabled = false;
    }
  });

  reloadMonitors.addEventListener("click", () => {
    if (session) loadMonitors(session.signal);
  });
  reloadStation.addEventListener("click", () => {
    if (session) loadStation(session.signal);
  });

  function reset() {
    session?.abort();
    session = null;
    savedInterval = null;
    monitorForm.reset();
    monitorList.replaceChildren();
    setMonitorBusy(true);
    stationForm.reset();
    stationControls.disabled = true;
    reloadMonitors.hidden = true;
    reloadStation.hidden = true;
    announce(monitorMessage, "");
    announce(stationMessage, "");
    showSchedule();
  }

  function open() {
    reset();
    session = new AbortController();
    loadMonitors(session.signal);
    loadStation(session.signal);
  }

  return { open, reset };
}
