(function () {
  window.OceanRescue = window.OceanRescue || {};

  var audioContext = null;
  var masterSoundGain = null;
  var soundVolume = 70;
  var voiceVolume = 85;
  var currentUtterance = null;
  var lastSpokenText = "";
  var lastSpokenOptions = null;
  var isPausedSpeaking = false;
  var speechQueue = [];
  var AUDIO_STORAGE_KEY = "ocean_rescue_audio_settings";

  // Per-character voices for the spoken rescue dialogue. Every line the child
  // hears in Ocean Rescue is English, so the default utterance language is
  // English too; a Korean line opts back in explicitly.
  var DEFAULT_SPEECH_LANG = "en-US";
  var SPEECH_VOICES = {
    peso: { pitch: 1.18, rate: 1.0 },
    tweak: { pitch: 1.32, rate: 1.05 },
    barnacles: { pitch: 0.82, rate: 0.9 },
    target: { pitch: 1.45, rate: 1.08 }
  };

  function loadAudioSettings() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        var raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (typeof parsed.sound === "number" && parsed.sound >= 0 && parsed.sound <= 100) {
            soundVolume = Math.round(parsed.sound);
          }
          if (typeof parsed.voice === "number" && parsed.voice >= 0 && parsed.voice <= 100) {
            voiceVolume = Math.round(parsed.voice);
          }
        }
      }
    } catch (e) {}
  }

  function saveAudioSettings() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(
          AUDIO_STORAGE_KEY,
          JSON.stringify({ sound: soundVolume, voice: voiceVolume })
        );
      }
    } catch (e) {}
  }

  function getAudioContext() {
    if (!audioContext && typeof window !== "undefined") {
      var AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioContext = new AudioContextClass();
        masterSoundGain = audioContext.createGain();
        masterSoundGain.gain.setValueAtTime(soundVolume / 100, audioContext.currentTime);
        masterSoundGain.connect(audioContext.destination);
      }
    }
    return audioContext;
  }

  loadAudioSettings();

  // Speak the queued lines in order. `speakSynthesis.cancel()` runs before
  // every utterance, so a plain sequence of `speak()` calls would cancel the
  // previous line; the queue keeps each line audible in turn.
  function runSpeechQueue() {
    if (speechQueue.length === 0) {
      return false;
    }
    if (typeof Audio._speakUtterance !== "function") {
      speechQueue.length = 0;
      return false;
    }
    var item = speechQueue.shift();
    Audio._speakUtterance(item.text, item.options, function () {
      runSpeechQueue();
    });
    return true;
  }

  var Audio = window.OceanRescue.Audio || {
    prime: function () {
      var ctx = getAudioContext();
      if (ctx && ctx.state === "suspended" && typeof ctx.resume === "function") {
        ctx.resume();
      }
    },
    setSoundVolume: function (vol) {
      soundVolume = Math.max(0, Math.min(100, Math.round(Number(vol) || 0)));
      saveAudioSettings();
      var ctx = getAudioContext();
      if (ctx && masterSoundGain && masterSoundGain.gain) {
        masterSoundGain.gain.setValueAtTime(soundVolume / 100, ctx.currentTime);
      }
    },
    setVoiceVolume: function (vol) {
      voiceVolume = Math.max(0, Math.min(100, Math.round(Number(vol) || 0)));
      saveAudioSettings();
    },
    getSettings: function () {
      return { sound: soundVolume, voice: voiceVolume };
    },
    testSoundVolume: function () {
      this.playClick();
    },
    testVoiceVolume: function () {
      this.speak("옥토넛 출동 준비 완료!", { companion: "barnacles", lang: "ko-KR" });
    },
    playClick: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.exponentialRampToValueAtTime(800, now + 0.05);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.07);
      } catch (e) {}
    },
    playSelect: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.11);
      } catch (e) {}
    },
    playDoorOpen: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.linearRampToValueAtTime(320, now + 0.35);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.42);
      } catch (e) {}
    },
    playGoalBanner: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var notes = [587.33, 880];
        for (var i = 0; i < notes.length; i += 1) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          var start = now + (i * 0.1);
          osc.type = "sine";
          osc.frequency.setValueAtTime(notes[i], start);
          gain.gain.setValueAtTime(0.25, start);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
          osc.connect(gain);
          gain.connect(masterSoundGain);
          osc.start(start);
          osc.stop(start + 0.3);
        }
      } catch (e) {}
    },
    playBump: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.exponentialRampToValueAtTime(40, now + 0.15);
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.2);
      } catch (e) {}
    },
    playCut: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1200, now);
        osc.frequency.exponentialRampToValueAtTime(400, now + 0.08);
        gain.gain.setValueAtTime(0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.12);
      } catch (e) {}
    },
    playGrab: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.exponentialRampToValueAtTime(500, now + 0.09);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.12);
      } catch (e) {}
    },
    playDrop: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.18);
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.22);
      } catch (e) {}
    },
    playConnect: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc1 = ctx.createOscillator();
        var osc2 = ctx.createOscillator();
        var gain = ctx.createGain();
        osc1.type = "sine";
        osc2.type = "triangle";
        osc1.frequency.setValueAtTime(880, now);
        osc2.frequency.setValueAtTime(1760, now + 0.04);
        gain.gain.setValueAtTime(0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(masterSoundGain);
        osc1.start(now);
        osc2.start(now + 0.04);
        osc1.stop(now + 0.24);
        osc2.stop(now + 0.24);
      } catch (e) {}
    },
    playSuccess: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var notes = [523.25, 659.25, 783.99, 1046.50];
        for (var i = 0; i < notes.length; i += 1) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          var start = now + (i * 0.08);
          osc.type = "sine";
          osc.frequency.setValueAtTime(notes[i], start);
          gain.gain.setValueAtTime(0.3, start);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
          osc.connect(gain);
          gain.connect(masterSoundGain);
          osc.start(start);
          osc.stop(start + 0.38);
        }
      } catch (e) {}
    },
    playWrong: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(260, now);
        osc.frequency.linearRampToValueAtTime(190, now + 0.15);
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.24);
      } catch (e) {}
    },
    playWhaleCall: function () {
      if (soundVolume <= 0) return;
      var ctx = getAudioContext();
      if (!ctx || !masterSoundGain) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.3);
        osc.frequency.exponentialRampToValueAtTime(320, now + 0.6);
        gain.gain.setValueAtTime(0.01, now);
        gain.gain.linearRampToValueAtTime(0.4, now + 0.2);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
        osc.connect(gain);
        gain.connect(masterSoundGain);
        osc.start(now);
        osc.stop(now + 0.75);
      } catch (e) {}
    },
    // Speak one utterance. A direct line interrupts whatever is queued.
    _speakUtterance: function (text, options, onDone) {
      var voice = null;
      if (
        options &&
        typeof options.companion === "string" &&
        Object.prototype.hasOwnProperty.call(SPEECH_VOICES, options.companion)
      ) {
        voice = SPEECH_VOICES[options.companion];
      }
      var finish = function () {
        if (options && typeof options.onEnd === "function") options.onEnd();
        if (typeof onDone === "function") onDone();
      };
      var doSpeak = function () {
        try {
          var utterance = new window.SpeechSynthesisUtterance(text);
          utterance.lang = (
            options &&
            typeof options.lang === "string" &&
            options.lang.length > 0
          ) ? options.lang : DEFAULT_SPEECH_LANG;
          utterance.volume = voiceVolume / 100;
          utterance.rate = (options && typeof options.rate === "number") ? options.rate : (voice ? voice.rate : 0.95);
          utterance.pitch = (options && typeof options.pitch === "number") ? options.pitch : (voice ? voice.pitch : 1.0);
          currentUtterance = utterance;
          utterance.onend = function () {
            currentUtterance = null;
            finish();
          };
          utterance.onerror = function () {
            currentUtterance = null;
            finish();
          };
          window.speechSynthesis.speak(utterance);
        } catch (e) {
          finish();
        }
      };
      if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
        window.setTimeout(doSpeak, 0);
      } else {
        doSpeak();
      }
      return true;
    },
    speak: function (text, options) {
      if (!text || typeof text !== "string" || voiceVolume <= 0) return false;
      if (typeof window === "undefined" || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance === "undefined") return false;
      if (typeof this._speakUtterance !== "function") return false;
      lastSpokenText = text;
      lastSpokenOptions = options || null;
      speechQueue.length = 0;
      try { window.speechSynthesis.cancel(); } catch (e) {}
      this._speakUtterance(text, options, null);
      return true;
    },
    // Speak several lines one after another. Each line keeps its own voice,
    // so the companion and the rescue target are heard as different speakers.
    speakSequence: function (items) {
      if (!Array.isArray(items) || items.length === 0) return false;
      if (voiceVolume <= 0) return false;
      if (typeof window === "undefined" || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance === "undefined") return false;
      if (typeof this._speakUtterance !== "function") return false;
      var pending = [];
      for (var i = 0; i < items.length; i += 1) {
        var item = items[i];
        if (!item || typeof item.text !== "string" || item.text.length === 0) continue;
        pending.push(item);
      }
      if (pending.length === 0) return false;
      lastSpokenText = pending[pending.length - 1].text;
      lastSpokenOptions = pending[pending.length - 1].options || null;
      speechQueue.length = 0;
      try { window.speechSynthesis.cancel(); } catch (e) {}
      for (var q = 0; q < pending.length; q += 1) {
        speechQueue.push(pending[q]);
      }
      runSpeechQueue();
      return true;
    },
    cancelSpeech: function () {
      currentUtterance = null;
      speechQueue.length = 0;
      if (typeof window !== "undefined" && window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
      }
    },
    pauseSpeech: function () {
      if (currentUtterance) {
        isPausedSpeaking = true;
        this.cancelSpeech();
      }
    },
    resumeSpeech: function () {
      if (isPausedSpeaking && lastSpokenText) {
        isPausedSpeaking = false;
        this.speak(lastSpokenText, lastSpokenOptions);
      }
    },
    isSpeaking: function () {
      return currentUtterance !== null || (typeof window !== "undefined" && window.speechSynthesis && window.speechSynthesis.speaking);
    }
  };

  window.OceanRescue.Audio = Audio;
})();
