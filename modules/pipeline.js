// Pipeline: every candidate as a card in a column per stage. Tap a card to see details and move them along.
App.register({
  id: "pipeline",
  title: "Pipeline",
  icon: "🗂️",
  async render(root, data) {
    const { h } = App;
    root.append(App.header("Pipeline", "Every candidate by hiring stage. Tap a card to see details and change their stage."));

    let candidates;
    try {
      candidates = await App.api.listCandidates();
    } catch (err) {
      root.append(App.notice(err.message + " (Go to Settings.)", "red"));
      return;
    }

    let selectedId = null;
    let fileUrls = []; // temporary links made in trial mode; tidied up when another card is opened

    // ----- filters -----
    const roleSelect = h("select", { onchange: drawBoard, "aria-label": "Filter by role" },
      h("option", { value: "" }, "All roles"),
      data.openings.map((o) => h("option", { value: o.id }, o.title))
    );
    const search = h("input", { type: "search", placeholder: "Search by name…", oninput: drawBoard, "aria-label": "Search by name" });

    const board = h("div", { class: "board" });
    const details = h("div", {});
    root.append(h("div", { class: "filters" }, roleSelect, search), board, details);

    function drawBoard() {
      const role = roleSelect.value;
      const q = search.value.trim().toLowerCase();
      const shown = candidates.filter((c) => (!role || c.openingId === role) && (!q || (c.name || "").toLowerCase().includes(q)));

      board.replaceChildren(...App.STAGES.map((stage) => {
        const inStage = shown.filter((c) => c.stage === stage).sort((a, b) => (b.appliedOn || "").localeCompare(a.appliedOn || ""));
        return h("div", { class: "column" },
          h("div", { class: "column-head" }, App.stageBadge(stage), h("span", { class: "muted" }, inStage.length)),
          inStage.length ? inStage.map(card) : h("p", { class: "muted", style: { fontSize: "12px" } }, "—")
        );
      }));
    }

    function card(c) {
      const o = App.opening(c.openingId);
      return h("div", {
        class: "cand" + (c.id === selectedId ? " selected" : ""),
        role: "button",
        tabindex: "0",
        onclick: () => select(c.id),
        onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(c.id); } },
      },
        h("strong", {}, c.name),
        h("div", { class: "muted" }, o ? o.subject : c.openingId),
        h("div", { class: "muted" }, `${c.experienceYears || 0} yrs`, " ", c.cv ? "📄" : "", c.recording ? "🎙️" : "")
      );
    }

    function select(id) {
      selectedId = id;
      drawBoard();
      drawDetails();
      details.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function drawDetails() {
      fileUrls.forEach((u) => u.startsWith("blob:") && URL.revokeObjectURL(u));
      fileUrls = [];
      const c = candidates.find((x) => x.id === selectedId);
      if (!c) return details.replaceChildren();
      const o = App.opening(c.openingId);

      // CV link and recording player (files may live on the server or in this browser)
      const cvSlot = h("span", { class: "muted" }, c.cv ? "Loading…" : "No CV uploaded");
      const audioSlot = h("div", { class: "muted" }, c.recording ? "Loading…" : "No recording");
      if (c.cv) {
        App.api.fileUrl(c.cv).then((url) => {
          if (url) fileUrls.push(url);
          cvSlot.replaceWith(url ? h("a", { class: "btn", href: url, target: "_blank", rel: "noopener" }, "📄 Open CV") : h("span", { class: "muted" }, "CV file not found"));
        }).catch((err) => cvSlot.replaceWith(App.notice(err.message, "red")));
      }
      if (c.recording) {
        App.api.fileUrl(c.recording).then((url) => {
          if (url) fileUrls.push(url);
          audioSlot.replaceWith(url ? h("audio", { controls: true, preload: "metadata", src: url, style: { width: "100%", maxWidth: "420px" } }) : h("div", { class: "muted" }, "Recording file not found"));
        }).catch((err) => audioSlot.replaceWith(App.notice(err.message, "red")));
      }

      // What they said: transcript first, otherwise their typed "about me"
      let said;
      if (c.transcript) said = [h("h3", {}, "Transcript of their introduction"), h("pre", { class: "ai" }, c.transcript)];
      else if (c.aboutMe) said = [h("h3", {}, "About me (typed)"), h("pre", { class: "ai" }, c.aboutMe)];
      else said = [h("p", { class: "muted" }, "No transcript or about-me text.")];

      // Change stage
      const stageSelect = h("select", { "aria-label": "Stage" }, App.STAGES.map((s) => h("option", { value: s, selected: s === c.stage }, s)));
      const msg = h("div", { style: { marginTop: "10px" } });
      const saveBtn = h("button", { class: "primary", onclick: async () => {
        const stage = stageSelect.value;
        if (stage === c.stage) { msg.replaceChildren(App.notice(`${c.name} is already in ${stage}.`, "blue")); return; }
        saveBtn.disabled = true;
        msg.replaceChildren(App.notice("Saving…"));
        try {
          const updated = await App.api.updateCandidate(c.id, { stage });
          Object.assign(c, updated && updated.id ? updated : { stage });
          drawBoard();
          stageBadgeSlot.replaceChildren(App.stageBadge(c.stage));
          msg.replaceChildren(App.notice(`Saved. ${c.name} is now in ${c.stage}.`, "green"));
        } catch (err) {
          msg.replaceChildren(App.notice(err.message, "red"));
        } finally {
          saveBtn.disabled = false;
        }
      } }, "Save");
      const stageBadgeSlot = h("span", {}, App.stageBadge(c.stage));

      const link = (href, text) => (text ? h("a", { href }, text) : "—");
      details.replaceChildren(
        h("div", { class: "card" },
          h("div", { class: "page-header", style: { marginBottom: "10px" } },
            h("div", {}, h("h2", { style: { margin: 0 } }, c.name), h("p", { class: "muted" }, o ? o.title : c.openingId)),
            stageBadgeSlot
          ),
          // two columns on a laptop, one under the other on a phone
          h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" } },
            h("dl", { class: "kv" },
              h("dt", {}, "Email"), h("dd", {}, link("mailto:" + c.email, c.email)),
              h("dt", {}, "Phone"), h("dd", {}, link("tel:" + (c.phone || "").replace(/[^\d+]/g, ""), c.phone)),
              h("dt", {}, "Qualification"), h("dd", {}, c.qualification || "—"),
              h("dt", {}, "B.Ed"), h("dd", {}, c.bEd ? "Yes" : "No"),
              h("dt", {}, "Experience"), h("dd", {}, `${c.experienceYears || 0} years`),
              h("dt", {}, "Current school"), h("dd", {}, c.currentSchool || "—"),
              h("dt", {}, "Applied"), h("dd", {}, App.date(c.appliedOn)),
              h("dt", {}, "Source"), h("dd", {}, c.source || "—")
            ),
            h("div", {},
              h("h3", {}, "CV"), cvSlot,
              h("h3", { style: { marginTop: "14px" } }, "Introduction recording"), audioSlot
            )
          ),
          h("div", { style: { marginTop: "14px" } }, said),
          h("h3", { style: { marginTop: "14px" } }, "Change stage"),
          h("div", { class: "row", style: { alignItems: "center" } }, stageSelect, saveBtn),
          msg
        )
      );
    }

    drawBoard();
  },
});
