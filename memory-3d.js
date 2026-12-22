/*
 * Memory 3D - drop-in visual extension
 * Load after the original game script. No game functions or state are replaced.
 */
(() => {
  "use strict";

  const STORAGE_KEY = "memory-3d-enabled-v1";
  const READY_KEY = "memory3dReady";

  function init() {
    const root = document.documentElement;
    if (root.dataset[READY_KEY] === "true") return;

    const form = document.getElementById("setup-form");
    const settingsGrid = form && form.querySelector(".settings-grid");
    const gamePanel = document.getElementById("game-panel");
    const board = document.getElementById("board");
    const result = document.getElementById("result");
    const resultTitle = document.getElementById("result-title");
    const turnIndicator = document.getElementById("turn-indicator");
    const turnText = document.getElementById("turn-text");
    const message = document.getElementById("message");
    if (!form || !settingsGrid || !gamePanel || !board || !result || !resultTitle || !turnIndicator || !turnText || !message) return;

    root.dataset[READY_KEY] = "true";

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointerQuery = window.matchMedia("(pointer: fine)");
    const requestFrame = window.requestAnimationFrame
      ? window.requestAnimationFrame.bind(window)
      : callback => window.setTimeout(() => callback(performance.now()), 16);
    const cancelFrame = window.cancelAnimationFrame
      ? window.cancelAnimationFrame.bind(window)
      : window.clearTimeout.bind(window);

    let storedPreference = null;
    try {
      storedPreference = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      storedPreference = null;
    }

    let enabled = storedPreference === null ? !motionQuery.matches : storedPreference === "on";
    let userOverride = storedPreference !== null;

    const toggleRow = document.createElement("div");
    toggleRow.className = "memory-3d-toggle-row";

    const toggleLabel = document.createElement("label");
    toggleLabel.className = "memory-3d-toggle";
    toggleLabel.htmlFor = "memory-3d-toggle";

    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.id = "memory-3d-toggle";
    toggle.setAttribute("role", "switch");

    const toggleText = document.createElement("span");
    toggleText.id = "memory-3d-toggle-text";

    const toggleHint = document.createElement("span");
    toggleHint.className = "memory-3d-toggle-hint";
    toggleHint.textContent = "Perspektive, Karten-Flip und kurze Statuseffekte";

    toggleLabel.appendChild(toggle);
    toggleLabel.appendChild(toggleText);
    toggleRow.appendChild(toggleLabel);
    toggleRow.appendChild(toggleHint);
    form.insertBefore(toggleRow, settingsGrid.nextSibling);

    const stage = document.createElement("div");
    stage.className = "memory-3d-stage";
    stage.dataset.size = board.dataset.size || "4";
    board.parentNode.insertBefore(stage, board);
    stage.appendChild(board);

    gamePanel.classList.add("memory-3d-enhanced");

    const confettiCanvas = document.createElement("canvas");
    confettiCanvas.className = "memory-3d-confetti";
    confettiCanvas.setAttribute("aria-hidden", "true");
    gamePanel.appendChild(confettiCanvas);

    let confettiContext = null;
    try {
      confettiContext = confettiCanvas.getContext("2d");
    } catch (error) {
      confettiContext = null;
    }

    let activeCard = null;
    let latestPointer = null;
    let pointerFrame = 0;
    let confettiFrame = 0;
    let confettiParticles = [];
    let confettiStartedAt = 0;
    let confettiWidth = 0;
    let confettiHeight = 0;
    let visualSeed = 0x1a2b3c4d;
    let resultWasHidden = result.hidden;
    let lastMessage = message.textContent;
    let lastTurnText = turnText.textContent;

    const cardStates = new WeakMap();
    const confettiColors = ["#5eead4", "#fbbf24", "#a5b4fc", "#f8fafc", "#34d399"];

    function effectsAreActive() {
      return enabled && !motionQuery.matches;
    }

    function visualRandom() {
      visualSeed = (Math.imul(visualSeed, 1664525) + 1013904223) >>> 0;
      return visualSeed / 4294967296;
    }

    function resetCard(card) {
      if (!card) return;
      card.style.removeProperty("--memory-3d-rx");
      card.style.removeProperty("--memory-3d-ry");
      card.style.removeProperty("--memory-3d-specular-x");
    }

    function resetPointer() {
      if (pointerFrame) cancelFrame(pointerFrame);
      pointerFrame = 0;
      latestPointer = null;
      resetCard(activeCard);
      activeCard = null;
    }

    function updatePointerTilt() {
      pointerFrame = 0;
      if (!activeCard || !latestPointer || !effectsAreActive() || !finePointerQuery.matches) return;
      if (!activeCard.isConnected || activeCard.classList.contains("is-matched")) {
        resetPointer();
        return;
      }

      const rect = activeCard.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.max(-0.5, Math.min(0.5, (latestPointer.clientX - rect.left) / rect.width - 0.5));
      const py = Math.max(-0.5, Math.min(0.5, (latestPointer.clientY - rect.top) / rect.height - 0.5));
      const tiltX = board.dataset.size === "8" ? 5 : 10;
      const tiltY = board.dataset.size === "8" ? 6 : 12;

      activeCard.style.setProperty("--memory-3d-rx", (-py * 2 * tiltX).toFixed(2) + "deg");
      activeCard.style.setProperty("--memory-3d-ry", (px * 2 * tiltY).toFixed(2) + "deg");
      activeCard.style.setProperty("--memory-3d-specular-x", (50 + px * 160).toFixed(1) + "%");
    }

    function clearConfetti() {
      if (confettiFrame) cancelFrame(confettiFrame);
      confettiFrame = 0;
      confettiParticles = [];
      gamePanel.classList.remove("memory-3d-celebrating");
      window.removeEventListener("resize", sizeConfetti);
      if (confettiContext) confettiContext.clearRect(0, 0, confettiWidth, confettiHeight);
    }

    function sizeConfetti() {
      if (!confettiContext) return;
      const rect = gamePanel.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      confettiWidth = Math.max(1, rect.width);
      confettiHeight = Math.max(1, rect.height);
      confettiCanvas.width = Math.round(confettiWidth * ratio);
      confettiCanvas.height = Math.round(confettiHeight * ratio);
      confettiContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function drawConfetti(now) {
      confettiFrame = 0;
      if (!confettiContext || !enabled || motionQuery.matches) {
        clearConfetti();
        return;
      }

      const elapsed = now - confettiStartedAt;
      const seconds = Math.max(0, elapsed / 1000);
      const opacity = Math.max(0, 1 - elapsed / 1800);
      confettiContext.clearRect(0, 0, confettiWidth, confettiHeight);

      for (const particle of confettiParticles) {
        const x = particle.x + particle.vx * seconds;
        const y = particle.y + particle.vy * seconds + 0.5 * particle.gravity * seconds * seconds;
        confettiContext.save();
        confettiContext.translate(x, y);
        confettiContext.rotate(particle.rotation + particle.spin * seconds);
        confettiContext.globalAlpha = opacity;
        confettiContext.fillStyle = particle.color;
        confettiContext.fillRect(-particle.size / 2, -particle.size / 3, particle.size, particle.size * 0.66);
        confettiContext.restore();
      }

      if (elapsed < 1800 && opacity > 0) {
        confettiFrame = requestFrame(drawConfetti);
      } else {
        clearConfetti();
      }
    }

    function startConfetti() {
      clearConfetti();
      if (!effectsAreActive() || result.hidden || !confettiContext) return;

      gamePanel.classList.add("memory-3d-celebrating");
      sizeConfetti();
      window.addEventListener("resize", sizeConfetti, { passive: true });

      visualSeed = 0x1a2b3c4d;
      const count = board.dataset.size === "8" ? 28 : 42;
      confettiParticles = Array.from({ length: count }, (unused, index) => ({
        x: visualRandom() * confettiWidth,
        y: -12 - visualRandom() * confettiHeight * 0.22,
        vx: (visualRandom() - 0.5) * 96,
        vy: 45 + visualRandom() * 105,
        gravity: 75 + visualRandom() * 85,
        rotation: visualRandom() * Math.PI,
        spin: (visualRandom() - 0.5) * 8,
        size: 4 + visualRandom() * 5,
        color: confettiColors[index % confettiColors.length]
      }));
      confettiStartedAt = performance.now();
      confettiFrame = requestFrame(drawConfetti);
    }

    function temporaryClass(element, className, duration) {
      if (!effectsAreActive()) return;
      element.classList.add(className);
      window.setTimeout(() => element.classList.remove(className), duration);
    }

    function isWinResult() {
      const title = resultTitle.textContent.trim();
      return title === "Geschafft!" || title === "Du gewinnst!";
    }

    function setEnabled(nextEnabled, persist) {
      enabled = Boolean(nextEnabled);
      root.setAttribute("data-memory-3d", enabled ? "on" : "off");
      root.setAttribute("data-memory-3d-motion", motionQuery.matches ? "reduce" : "full");
      toggle.checked = enabled;
      toggle.setAttribute("aria-checked", String(enabled));
      toggleText.textContent = enabled ? "3D-Effekte: An" : "3D-Effekte: Aus";
      toggleHint.textContent = motionQuery.matches
        ? "Reduzierte Bewegung: statische Darstellung ohne Animationen"
        : "Perspektive, Karten-Flip und kurze Statuseffekte";

      if (!enabled) {
        resetPointer();
        clearConfetti();
        result.classList.remove("memory-3d-result-active");
        gamePanel.querySelectorAll(
          ".memory-3d-is-mismatch, .memory-3d-just-matched, .memory-3d-ai-choice, .memory-3d-turn-pulse"
        ).forEach(element => {
          element.classList.remove(
            "memory-3d-is-mismatch",
            "memory-3d-just-matched",
            "memory-3d-ai-choice",
            "memory-3d-turn-pulse"
          );
        });
      } else if (!result.hidden && isWinResult()) {
        result.classList.add("memory-3d-result-active");
      }

      if (persist) {
        try {
          window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
        } catch (error) {
          // The original game handles its own storage availability separately.
        }
      }
    }

    toggle.addEventListener("change", () => {
      userOverride = true;
      setEnabled(toggle.checked, true);
    });

    board.addEventListener("pointermove", event => {
      if (!effectsAreActive() || !finePointerQuery.matches || event.pointerType === "touch") return;
      const card = event.target && event.target.closest ? event.target.closest(".card") : null;
      if (!card || !board.contains(card) || card.classList.contains("is-matched")) {
        if (activeCard) resetPointer();
        return;
      }
      if (card !== activeCard) {
        resetCard(activeCard);
        activeCard = card;
      }
      latestPointer = { clientX: event.clientX, clientY: event.clientY };
      if (!pointerFrame) pointerFrame = requestFrame(updatePointerTilt);
    }, { passive: true });

    board.addEventListener("pointerleave", resetPointer, { passive: true });
    board.addEventListener("pointercancel", resetPointer, { passive: true });

    const boardObserver = new MutationObserver(mutations => {
      let rebuild = false;
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          if (mutation.target === board) rebuild = true;
          continue;
        }
        if (mutation.target === board && mutation.attributeName === "data-size") {
          stage.dataset.size = board.dataset.size || "4";
          continue;
        }
        if (mutation.type !== "attributes" || mutation.attributeName !== "class") continue;
        const card = mutation.target;
        if (!card.classList || !card.classList.contains("card")) continue;

        const previous = cardStates.get(card) || { visible: false, matched: false };
        const current = {
          visible: card.classList.contains("is-visible"),
          matched: card.classList.contains("is-matched")
        };

        if (current.visible && !previous.visible && effectsAreActive() && turnIndicator.dataset.turn === "ai") {
          temporaryClass(card, "memory-3d-ai-choice", 700);
        }
        if (current.matched && !previous.matched) {
          temporaryClass(card, "memory-3d-just-matched", 460);
        }
        cardStates.set(card, current);
      }
      if (rebuild) resetPointer();
    });
    boardObserver.observe(board, {
      attributes: true,
      attributeFilter: ["class", "data-size"],
      childList: true,
      subtree: true
    });

    const messageObserver = new MutationObserver(() => {
      const text = message.textContent.trim();
      if (text === lastMessage) return;
      lastMessage = text;
      if (!effectsAreActive()) return;
      if (text === "Keine Übereinstimmung." || text === "Die KI hat kein Paar gefunden.") {
        board.querySelectorAll(".card.is-visible:not(.is-matched)").forEach(card => {
          temporaryClass(card, "memory-3d-is-mismatch", 360);
        });
      }
    });
    messageObserver.observe(message, { childList: true, subtree: true, characterData: true });

    const turnObserver = new MutationObserver(() => {
      const text = turnText.textContent.trim();
      if (text === lastTurnText) return;
      lastTurnText = text;
      temporaryClass(turnIndicator, "memory-3d-turn-pulse", 480);
    });
    turnObserver.observe(turnText, { childList: true, subtree: true, characterData: true });

    const resultObserver = new MutationObserver(() => {
      if (result.hidden === resultWasHidden) return;
      resultWasHidden = result.hidden;
      if (resultWasHidden) {
        result.classList.remove("memory-3d-result-active");
        clearConfetti();
      } else if (enabled && isWinResult()) {
        result.classList.add("memory-3d-result-active");
        startConfetti();
      }
    });
    resultObserver.observe(result, { attributes: true, attributeFilter: ["hidden"] });

    const handleMotionChange = event => {
      root.setAttribute("data-memory-3d-motion", event.matches ? "reduce" : "full");
      toggleHint.textContent = event.matches
        ? "Reduzierte Bewegung: statische Darstellung ohne Animationen"
        : "Perspektive, Karten-Flip und kurze Statuseffekte";
      resetPointer();
      if (event.matches) clearConfetti();
      if (!userOverride) setEnabled(!event.matches, false);
    };
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", handleMotionChange);
    } else if (typeof motionQuery.addListener === "function") {
      motionQuery.addListener(handleMotionChange);
    }

    window.addEventListener("pagehide", () => {
      resetPointer();
      clearConfetti();
    }, { once: true });

    setEnabled(enabled, false);

    window.Memory3D = Object.freeze({
      setEnabled: value => setEnabled(Boolean(value), true),
      getState: () => ({
        enabled,
        reducedMotion: motionQuery.matches,
        boardSize: board.dataset.size || "4",
        activePointerCard: activeCard ? Number(activeCard.dataset.index) : null
      })
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
