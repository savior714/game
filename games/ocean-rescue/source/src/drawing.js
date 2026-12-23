(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var Terrain = root.Terrain;
  var SeaTurtle = root.SeaTurtle;
  var SeaTurtleScene = root.SeaTurtleScene;
  var Crab = root.Crab;
  var YoungWhale = root.YoungWhale;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  function drawRescueSiteBackground(context, width, height, palette) {
    context.fillStyle = "#0a1e33";
    context.fillRect(0, 0, width, height);
    var bubbleSpacing = 96;
    context.fillStyle = "rgba(180, 220, 255, 0.30)";
    var bx = 40 - bubbleSpacing;
    while (bx < width) {
      context.beginPath();
      context.arc(bx + 40, Math.floor(height * 0.6), 5, 0, Math.PI * 2);
      context.fill();
      bx += bubbleSpacing;
    }
    context.fillStyle = palette[0];
    context.fillRect(0, Math.floor(height * 0.55), width, Math.floor(height * 0.45));
    context.fillStyle = palette[2];
    context.fillRect(0, Math.floor(height * 0.55), width, 8);
  }
  function youngWhaleTowingGeometry(snapshot) {
    var debris = host.youngWhaleDebrisById(snapshot.activeDebrisId);
    if (debris === null) {
      return null;
    }
    var gupCenter =
      snapshot.currentGupCenter === null
        ? YoungWhale.GupStart
        : snapshot.currentGupCenter;
    var debrisCenter =
      snapshot.currentDebrisCenter === null
        ? debris.start
        : snapshot.currentDebrisCenter;
    return {
      gupCenter: { x: gupCenter.x, y: gupCenter.y },
      hookCenter: {
        x: gupCenter.x + (YoungWhale.GupHook.x - YoungWhale.GupStart.x),
        y: gupCenter.y + (YoungWhale.GupHook.y - YoungWhale.GupStart.y)
      },
      debrisCenter: { x: debrisCenter.x, y: debrisCenter.y },
      debrisConnection: {
        x: debrisCenter.x + (debris.connection.x - debris.start.x),
        y: debrisCenter.y + (debris.connection.y - debris.start.y)
      }
    };
  }
  function drawRopeLine(context, rope, color, lineWidth) {
    drawRopeLineOffset(context, rope, color, lineWidth, 0);
  }
  function drawRopeLineOffset(context, rope, color, lineWidth, offsetX) {
    context.save();
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(rope.start.x + offsetX, rope.start.y);
    context.lineTo(rope.end.x + offsetX, rope.end.y);
    context.stroke();
    context.restore();
  }
  function drawCutRope(context, rope, color, lineWidth) {
    var mx = (rope.start.x + rope.end.x) / 2;
    var my = (rope.start.y + rope.end.y) / 2;
    var gap = 18;
    var dx = rope.end.x - rope.start.x;
    var dy = rope.end.y - rope.start.y;
    var length = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / length;
    var uy = dy / length;
    context.save();
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(rope.start.x, rope.start.y);
    context.lineTo(mx - ux * gap, my - uy * gap);
    context.stroke();
    context.beginPath();
    context.moveTo(mx + ux * gap, my + uy * gap);
    context.lineTo(rope.end.x, rope.end.y);
    context.stroke();
    context.restore();
  }
  function seaTurtleShakeOffset(failureCount) {
    if (failureCount % 2 === 0) {
      return -6;
    }
    return 6;
  }
  function drawSeaTurtleRope(context, rope, snapshot) {
    var completed = snapshot.completedRopeIds.indexOf(rope.id) !== -1;
    var isActive = snapshot.activeRopeId === rope.id;
    var feedback = snapshot.feedback;
    if (completed) {
      if (snapshot.complete) {
        drawCutRope(context, rope, "rgba(180, 190, 200, 0.25)", 4);
      } else {
        drawCutRope(context, rope, "rgba(180, 190, 200, 0.40)", 5);
      }
      return;
    }
    if (isActive) {
      if (feedback === "success") {
        drawRopeLine(context, rope, "rgba(143, 211, 168, 0.85)", 10);
        return;
      }
      if (feedback === "failure") {
        drawRopeLineOffset(
          context,
          rope,
          "#ff6b6b",
          8,
          seaTurtleShakeOffset(snapshot.failureCount)
        );
        return;
      }
      drawRopeLine(context, rope, "#ffd166", 8);
      return;
    }
    drawRopeLine(context, rope, "rgba(214, 226, 238, 0.55)", 4);
  }
  function drawSeaTurtleTurtle(context, snapshot) {
    var x = 930;
    var y = 420;
    if (snapshot.complete) {
      context.beginPath();
      context.arc(x, y, 66, 0, Math.PI * 2);
      context.fillStyle = "#8fd3a8";
      context.fill();
      context.beginPath();
      context.arc(x + 64, y - 20, 22, 0, Math.PI * 2);
      context.fillStyle = "#b8e3c4";
      context.fill();
      context.beginPath();
      context.arc(x - 64, y - 30, 14, 0, Math.PI * 2);
      context.fillStyle = "#9fd6b4";
      context.fill();
      context.beginPath();
      context.arc(x - 62, y + 34, 14, 0, Math.PI * 2);
      context.fillStyle = "#9fd6b4";
      context.fill();
      context.fillStyle = "#0a1e33";
      context.font = "16px system-ui, sans-serif";
      context.textAlign = "center";
      context.fillText("Free!", x, y + 4);
      return;
    }
    context.beginPath();
    context.arc(x, y, 60, 0, Math.PI * 2);
    context.fillStyle = "#6fae87";
    context.fill();
    context.beginPath();
    context.arc(x + 58, y - 18, 20, 0, Math.PI * 2);
    context.fillStyle = "#9ad0a8";
    context.fill();
    context.beginPath();
    context.arc(x - 54, y - 24, 12, 0, Math.PI * 2);
    context.fillStyle = "#8ec9a2";
    context.fill();
    context.beginPath();
    context.arc(x - 50, y + 26, 12, 0, Math.PI * 2);
    context.fillStyle = "#8ec9a2";
    context.fill();
  }
  function drawSeaTurtleActiveMarkers(context, snapshot) {
    if (snapshot.activeRopeId === null) {
      return;
    }
    var rope = host.ropeById(snapshot.activeRopeId);
    if (rope === null) {
      return;
    }
    var enlarged = snapshot.helpLevel >= 2;
    var startRadius = enlarged ? 30 : 22;
    var endRadius = enlarged ? 22 : 15;
    var startFill = enlarged ? "#ffffff" : "#ffd166";
    context.beginPath();
    context.arc(rope.start.x, rope.start.y, startRadius + 8, 0, Math.PI * 2);
    context.fillStyle = "rgba(255, 209, 102, 0.25)";
    context.fill();
    context.beginPath();
    context.arc(rope.start.x, rope.start.y, startRadius, 0, Math.PI * 2);
    context.fillStyle = startFill;
    context.fill();
    context.beginPath();
    context.arc(rope.end.x, rope.end.y, endRadius, 0, Math.PI * 2);
    context.fillStyle = "#9ad0ff";
    context.fill();
    context.beginPath();
    context.arc(rope.end.x, rope.end.y, endRadius + 4, 0, Math.PI * 2);
    context.strokeStyle = "#ffffff";
    context.lineWidth = 3;
    context.stroke();
  }
  function drawSeaTurtleAssistedGuide(context, snapshot) {
    var rope = host.ropeById(snapshot.activeRopeId);
    if (rope === null) {
      return;
    }
    context.save();
    context.globalAlpha = 0.16;
    context.strokeStyle = "#bcd6ee";
    context.lineWidth = 200;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(rope.start.x, rope.start.y);
    context.lineTo(rope.end.x, rope.end.y);
    context.stroke();
    context.restore();
    context.save();
    context.strokeStyle = "#ffd166";
    context.lineWidth = 4;
    context.lineCap = "round";
    context.setLineDash([14, 12]);
    context.beginPath();
    context.moveTo(rope.start.x, rope.start.y);
    context.lineTo(rope.end.x, rope.end.y);
    context.stroke();
    context.restore();
  }
  function renderSeaTurtleFrame(pointerIntent) {
    if (SeaTurtleScene && SeaTurtleScene.isMounted()) {
      host.syncSeaTurtleScene(pointerIntent);
      return;
    }
    var canvas = host.resolvePaintCanvas();
    var context = host.resolvePaintContext();
    if (!canvas || !context) {
      return;
    }
    if (typeof context.clearRect !== "function") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (!SeaTurtle) {
      return;
    }
    var width = canvas.width;
    var height = canvas.height;
    if (typeof width !== "number" || typeof height !== "number") {
      return;
    }
    var snapshot = SeaTurtle.getSnapshot();
    renderLegacySeaTurtleFrame(snapshot, pointerIntent);
  }
  function renderLegacySeaTurtleFrame(snapshot, _intent) {
    var canvas = host.resolvePaintCanvas();
    var context = host.resolvePaintContext();
    if (!canvas || !context) {
      return;
    }
    if (typeof context.clearRect !== "function") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (!snapshot || typeof snapshot !== "object") {
      return;
    }
    var width = canvas.width;
    var height = canvas.height;
    if (typeof width !== "number" || typeof height !== "number") {
      return;
    }
    context.clearRect(0, 0, width, height);
    var layout = null;
    if (Terrain && typeof Terrain.getLayout === "function") {
      layout = Terrain.getLayout(host.getActiveRescueSequence().missionId);
    }
    var palette = host.getTerrainPalettes()["coral-reef"];
    if (layout && layout.environment && host.getTerrainPalettes()[layout.environment]) {
      palette = host.getTerrainPalettes()[layout.environment];
    }
    drawRescueSiteBackground(context, width, height, palette);
    drawSeaTurtleGup(context, height);
    drawSeaTurtleCutter(context, height);
    drawSeaTurtleTurtle(context, snapshot);
    var ropes = SeaTurtle.Ropes;
    for (var i = 0; i < ropes.length; i += 1) {
      drawSeaTurtleRope(context, ropes[i], snapshot);
    }
    drawSeaTurtleActiveMarkers(context, snapshot);
    if (snapshot.helpLevel >= 3) {
      drawSeaTurtleAssistedGuide(context, snapshot);
    }
    host.presentPaintFrame();
  }
  function drawSeaTurtleGup(context, height) {
    var gup = host.gupById(host.getActiveRescueSequence().gupId);
    var gupName = gup === null ? host.getActiveRescueSequence().gupId : gup.name;
    var gupY = Math.floor(height * 0.72);
    context.beginPath();
    context.arc(220, gupY, 36, 0, Math.PI * 2);
    context.fillStyle = "#ffd166";
    context.fill();
    context.fillStyle = "#0a1e33";
    context.font = "18px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(gupName, 220, gupY);
  }
  function drawSeaTurtleCutter(context, height) {
    var gupY = Math.floor(height * 0.72);
    context.beginPath();
    context.arc(520, gupY, 30, 0, Math.PI * 2);
    context.fillStyle = "#9ad0ff";
    context.fill();
    context.fillStyle = "#0a1e33";
    context.font = "16px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(host.getActiveRescueSequence().missionContent.toolLabel, 520, gupY - 44);
  }
  function renderCrabFrame() {
    var canvas = host.resolvePaintCanvas();
    var context = host.resolvePaintContext();
    if (!canvas || !context) {
      return;
    }
    if (typeof context.clearRect !== "function") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (!Crab) {
      return;
    }
    var width = canvas.width;
    var height = canvas.height;
    if (typeof width !== "number" || typeof height !== "number") {
      return;
    }
    var snapshot = Crab.getSnapshot();
    context.clearRect(0, 0, width, height);
    var layout = null;
    if (Terrain && typeof Terrain.getLayout === "function") {
      layout = Terrain.getLayout(host.getActiveRescueSequence().missionId);
    }
    var palette = host.getTerrainPalettes()["coral-reef"];
    if (layout && layout.environment && host.getTerrainPalettes()[layout.environment]) {
      palette = host.getTerrainPalettes()[layout.environment];
    }
    drawRescueSiteBackground(context, width, height, palette);
    drawCrabGup(context, height);
    drawCrabGrabber(context, height);
    drawCrabDropZone(context, snapshot);
    drawCrabArm(context, snapshot, height);
    drawCrabRocks(context, snapshot);
    drawCrabScene(context, snapshot);
    if (snapshot.helpLevel >= 2) {
      drawCrabHelpMarkers(context, snapshot);
    }
    if (snapshot.helpLevel >= 3) {
      drawCrabAssistedGuide(context, snapshot);
    }
    host.presentPaintFrame();
  }
  function drawCrabGup(context, height) {
    var gup = host.gupById(host.getActiveRescueSequence().gupId);
    var gupName = gup === null ? host.getActiveRescueSequence().gupId : gup.name;
    var gupY = Math.floor(height * 0.72);
    context.beginPath();
    context.arc(220, gupY, 36, 0, Math.PI * 2);
    context.fillStyle = "#ffd166";
    context.fill();
    context.fillStyle = "#0a1e33";
    context.font = "18px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(gupName, 220, gupY);
  }
  function drawCrabGrabber(context, height) {
    var base = CrabGrabberBase(height);
    context.beginPath();
    context.arc(base.x, base.y, 30, 0, Math.PI * 2);
    context.fillStyle = "#9ad0ff";
    context.fill();
    context.fillStyle = "#0a1e33";
    context.font = "16px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(host.getActiveRescueSequence().missionContent.toolLabel, base.x, base.y - 44);
  }
  function CrabGrabberBase(height) {
    if (Crab && Crab.Layout && Crab.Layout.grabberBase) {
      return Crab.Layout.grabberBase;
    }
    return { x: 520, y: Math.floor(height * 0.72) };
  }
  function drawRectOutline(context, x1, y1, x2, y2) {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y1);
    context.lineTo(x2, y2);
    context.lineTo(x1, y2);
    context.lineTo(x1, y1);
    context.stroke();
  }
  function drawCrabDropZone(context, snapshot) {
    var zone = Crab.DropZone;
    var x1 = zone.x - zone.width / 2;
    var x2 = zone.x + zone.width / 2;
    var y1 = zone.y - zone.height / 2;
    var y2 = zone.y + zone.height / 2;
    var highlight = snapshot.helpLevel >= 2;
    context.fillStyle = "rgba(154, 208, 255, 0.08)";
    context.fillRect(x1, y1, zone.width, zone.height);
    context.save();
    context.strokeStyle = highlight ? "#ffffff" : "rgba(154, 208, 255, 0.55)";
    context.lineWidth = highlight ? 4 : 3;
    drawRectOutline(context, x1, y1, x2, y2);
    context.restore();
    context.fillStyle = "rgba(214, 226, 238, 0.9)";
    context.font = "15px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText("Drop zone", zone.x, y2 + 24);
    if (snapshot.helpLevel >= 3) {
      var margin = Crab.Constants.assistedZoneMargin;
      context.save();
      context.strokeStyle = "rgba(255, 209, 102, 0.85)";
      context.lineWidth = 2;
      context.setLineDash([10, 8]);
      drawRectOutline(context, x1 - margin, y1 - margin, x2 + margin, y2 + margin);
      context.restore();
    }
  }
  function drawCrabArm(context, snapshot, height) {
    if (snapshot.activeRockId === null) {
      return;
    }
    var rock = host.crabRockById(snapshot.activeRockId);
    if (rock === null) {
      return;
    }
    var center = snapshot.currentRockCenter;
    var targetX = center === null ? rock.start.x : center.x;
    var targetY = center === null ? rock.start.y : center.y;
    var base = CrabGrabberBase(height);
    context.save();
    if (snapshot.grabbed) {
      context.strokeStyle = "rgba(154, 208, 255, 0.9)";
      context.lineWidth = 6;
    } else if (snapshot.holding) {
      context.strokeStyle = "rgba(154, 208, 255, 0.6)";
      context.lineWidth = 4;
      context.setLineDash([10, 8]);
    } else {
      context.strokeStyle = "rgba(154, 208, 255, 0.35)";
      context.lineWidth = 3;
      context.setLineDash([8, 10]);
    }
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(base.x, base.y);
    context.lineTo(targetX, targetY);
    context.stroke();
    context.restore();
  }
  function drawCrabRocks(context, snapshot) {
    for (var i = 0; i < Crab.Rocks.length; i += 1) {
      var rock = Crab.Rocks[i];
      if (snapshot.completedRockIds.indexOf(rock.id) !== -1) {
        drawCrabCompletedRock(context, rock);
        continue;
      }
      if (snapshot.activeRockId === rock.id) {
        drawCrabActiveRock(context, rock, snapshot);
        continue;
      }
      drawCrabPendingRock(context, rock);
    }
  }
  function drawCrabCompletedRock(context, rock) {
    context.beginPath();
    context.arc(rock.placed.x, rock.placed.y, rock.radius, 0, Math.PI * 2);
    context.fillStyle = "#8fd3a8";
    context.fill();
    context.beginPath();
    context.arc(rock.placed.x, rock.placed.y, rock.radius - 6, 0, Math.PI * 2);
    context.strokeStyle = "rgba(10, 30, 51, 0.4)";
    context.lineWidth = 2;
    context.stroke();
  }
  function drawCrabPendingRock(context, rock) {
    context.beginPath();
    context.arc(rock.start.x, rock.start.y, rock.radius, 0, Math.PI * 2);
    context.fillStyle = "#5c6b7a";
    context.fill();
    context.beginPath();
    context.arc(rock.start.x, rock.start.y, rock.radius - 6, 0, Math.PI * 2);
    context.strokeStyle = "rgba(10, 30, 51, 0.35)";
    context.lineWidth = 2;
    context.stroke();
  }
  function drawCrabActiveRock(context, rock, snapshot) {
    var center = snapshot.currentRockCenter;
    var x = center === null ? rock.start.x : center.x;
    var y = center === null ? rock.start.y : center.y;
    var feedback = snapshot.feedback;
    if (feedback === "failure") {
      x += seaTurtleShakeOffset(snapshot.failureCount);
    }
    if (feedback === "success") {
      context.beginPath();
      context.arc(x, y, rock.radius + 16, 0, Math.PI * 2);
      context.fillStyle = "rgba(143, 211, 168, 0.25)";
      context.fill();
    }
    context.beginPath();
    context.arc(x, y, rock.radius, 0, Math.PI * 2);
    if (feedback === "success") {
      context.fillStyle = "#8fd3a8";
    } else if (feedback === "failure") {
      context.fillStyle = "#ff6b6b";
    } else {
      context.fillStyle = "#ffd166";
    }
    context.fill();
    context.beginPath();
    context.arc(x, y, rock.radius + 8, 0, Math.PI * 2);
    context.strokeStyle = "#ffffff";
    context.lineWidth = 3;
    context.stroke();
  }
  function drawCrabScene(context, snapshot) {
    var crabCenter = Crab.Layout ? Crab.Layout.crabCenter : { x: 900, y: 500 };
    var x = crabCenter.x;
    var y = crabCenter.y;
    if (snapshot.complete) {
      context.beginPath();
      context.arc(x, y, 60, 0, Math.PI * 2);
      context.fillStyle = "#d98a5f";
      context.fill();
      context.beginPath();
      context.arc(x - 66, y - 6, 16, 0, Math.PI * 2);
      context.fillStyle = "#e8a06f";
      context.fill();
      context.beginPath();
      context.arc(x + 66, y - 6, 16, 0, Math.PI * 2);
      context.fillStyle = "#e8a06f";
      context.fill();
      context.fillStyle = "#0a1e33";
      context.font = "16px system-ui, sans-serif";
      context.textAlign = "center";
      context.fillText("Free!", x, y + 4);
      return;
    }
    var count = snapshot.completedRockIds.length;
    var lift = count * 14;
    context.beginPath();
    context.arc(x, y - lift, 42 + count * 6, 0, Math.PI * 2);
    context.fillStyle = "#c97b56";
    context.fill();
    if (count >= 1) {
      context.fillStyle = "#0a1e33";
      context.beginPath();
      context.arc(x - 16, y - lift - 6, 5, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(x + 16, y - lift - 6, 5, 0, Math.PI * 2);
      context.fill();
    }
    if (count >= 2) {
      context.beginPath();
      context.arc(x - 44 - lift, y - lift + 6, 12, 0, Math.PI * 2);
      context.fillStyle = "#e8a06f";
      context.fill();
      context.beginPath();
      context.arc(x + 44 + lift, y - lift + 6, 12, 0, Math.PI * 2);
      context.fillStyle = "#e8a06f";
      context.fill();
    }
  }
  function drawCrabHelpMarkers(context, snapshot) {
    if (snapshot.activeRockId === null) {
      return;
    }
    var rock = host.crabRockById(snapshot.activeRockId);
    if (rock === null) {
      return;
    }
    var center = snapshot.currentRockCenter;
    var x = center === null ? rock.start.x : center.x;
    var y = center === null ? rock.start.y : center.y;
    var hitRadius = Crab.Constants.assistedHitRadius;
    context.beginPath();
    context.arc(x, y, hitRadius, 0, Math.PI * 2);
    context.fillStyle = "rgba(255, 209, 102, 0.22)";
    context.fill();
    context.beginPath();
    context.arc(x, y, hitRadius, 0, Math.PI * 2);
    context.strokeStyle = "#ffffff";
    context.lineWidth = 3;
    context.stroke();
  }
  function drawCrabAssistedGuide(context, snapshot) {
    if (snapshot.activeRockId === null) {
      return;
    }
    var rock = host.crabRockById(snapshot.activeRockId);
    if (rock === null) {
      return;
    }
    context.save();
    context.strokeStyle = "#ffd166";
    context.lineWidth = 4;
    context.lineCap = "round";
    context.setLineDash([14, 12]);
    context.beginPath();
    context.moveTo(rock.start.x, rock.start.y);
    context.lineTo(Crab.DropZone.x, Crab.DropZone.y);
    context.stroke();
    context.restore();
  }
  function youngWhaleShakeOffset(failureCount) {
    if (failureCount % 2 === 0) {
      return -6;
    }
    return 6;
  }
  function drawYoungWhaleGup(context, snapshot) {
    var gup = host.gupById(host.getActiveRescueSequence().gupId);
    var gupName = gup === null ? host.getActiveRescueSequence().gupId : gup.name;
    var center =
      snapshot.currentGupCenter === null
        ? YoungWhale.GupStart
        : snapshot.currentGupCenter;
    context.beginPath();
    context.arc(center.x, center.y, 36, 0, Math.PI * 2);
    context.fillStyle = "#ffd166";
    context.fill();
    context.fillStyle = "#0a1e33";
    context.font = "18px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(gupName, center.x, center.y);
  }
  function drawYoungWhaleHook(context, snapshot) {
    var radius =
      snapshot.helpLevel >= 2
        ? YoungWhale.Constants.assistedHookRadius
        : YoungWhale.Constants.hookRadius;
    var center = YoungWhale.GupHook;
    if (snapshot.stage === "towing") {
      var geometry = youngWhaleTowingGeometry(snapshot);
      if (geometry !== null) {
        center = geometry.hookCenter;
      }
    }
    context.beginPath();
    context.arc(center.x, center.y, radius, 0, Math.PI * 2);
    context.strokeStyle = "#9ad0ff";
    context.lineWidth = 3;
    context.stroke();
    context.beginPath();
    context.arc(center.x, center.y, 12, 0, Math.PI * 2);
    context.fillStyle = "#9ad0ff";
    context.fill();
  }
  function drawYoungWhaleSafeSpot(context, snapshot) {
    if (snapshot.stage !== "towing") {
      return;
    }
    var debris = host.youngWhaleDebrisById(snapshot.activeDebrisId);
    if (debris === null) {
      return;
    }
    if (snapshot.completedDebrisIds.indexOf(debris.id) !== -1) {
      return;
    }
    var radius =
      snapshot.helpLevel >= 3
        ? YoungWhale.Constants.assistedSafeSpotRadius
        : YoungWhale.Constants.safeSpotRadius;
    var enlarged = snapshot.helpLevel >= 2;
    context.beginPath();
    context.arc(debris.safeSpot.x, debris.safeSpot.y, radius, 0, Math.PI * 2);
    context.fillStyle = "rgba(143, 211, 168, 0.18)";
    context.fill();
    context.beginPath();
    context.arc(debris.safeSpot.x, debris.safeSpot.y, radius, 0, Math.PI * 2);
    context.strokeStyle = enlarged ? "#ffffff" : "rgba(143, 211, 168, 0.7)";
    context.lineWidth = enlarged ? 4 : 3;
    context.stroke();
    context.fillStyle = "rgba(214, 226, 238, 0.9)";
    context.font = "15px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText("Safe spot", debris.safeSpot.x, debris.safeSpot.y + radius + 18);
  }
  function drawYoungWhaleDebris(context, snapshot) {
    for (var i = 0; i < YoungWhale.Debris.length; i += 1) {
      var debris = YoungWhale.Debris[i];
      if (snapshot.completedDebrisIds.indexOf(debris.id) !== -1) {
        drawYoungWhaleCompletedDebris(context, debris, snapshot);
        continue;
      }
      if (snapshot.activeDebrisId === debris.id) {
        drawYoungWhaleActiveDebris(context, debris, snapshot);
        continue;
      }
      drawYoungWhalePendingDebris(context, debris);
    }
  }
  function drawYoungWhaleCompletedDebris(context, debris, snapshot) {
    var x = debris.cleared.x;
    var y = debris.cleared.y;
    if (snapshot.feedback === "success") {
      context.beginPath();
      context.arc(x, y, debris.radius + 14, 0, Math.PI * 2);
      context.fillStyle = "rgba(143, 211, 168, 0.25)";
      context.fill();
    }
    context.beginPath();
    context.arc(x, y, debris.radius, 0, Math.PI * 2);
    context.fillStyle = "rgba(143, 211, 168, 0.65)";
    context.fill();
    context.beginPath();
    context.arc(x, y, debris.radius - 6, 0, Math.PI * 2);
    context.strokeStyle = "rgba(10, 30, 51, 0.4)";
    context.lineWidth = 2;
    context.stroke();
  }
  function drawYoungWhalePendingDebris(context, debris) {
    context.beginPath();
    context.arc(debris.start.x, debris.start.y, debris.radius, 0, Math.PI * 2);
    context.fillStyle = "#5c6b7a";
    context.fill();
  }
  function drawYoungWhaleActiveDebris(context, debris, snapshot) {
    var center = snapshot.currentDebrisCenter;
    var x = center === null ? debris.start.x : center.x;
    var y = center === null ? debris.start.y : center.y;
    var feedback = snapshot.feedback;
    if (feedback === "failure") {
      x += youngWhaleShakeOffset(snapshot.failureCount);
    }
    if (feedback === "success") {
      context.beginPath();
      context.arc(x, y, debris.radius + 14, 0, Math.PI * 2);
      context.fillStyle = "rgba(143, 211, 168, 0.25)";
      context.fill();
    }
    context.beginPath();
    context.arc(x, y, debris.radius, 0, Math.PI * 2);
    if (feedback === "success") {
      context.fillStyle = "#8fd3a8";
    } else if (feedback === "failure") {
      context.fillStyle = "#ff6b6b";
    } else {
      context.fillStyle = "#ffd166";
    }
    context.fill();
  }
  function drawYoungWhaleConnectionLine(context, snapshot, pointerX, pointerY) {
    if (snapshot.connected) {
      return;
    }
    if (snapshot.stage !== "connection") {
      return;
    }
    if (!snapshot.pointerActive) {
      return;
    }
    var debris = host.youngWhaleDebrisById(snapshot.activeDebrisId);
    if (debris === null) {
      return;
    }
    if (typeof pointerX !== "number" || typeof pointerY !== "number") {
      return;
    }
    if (typeof context.save === "function") {
      context.save();
    }
    if (snapshot.feedback === "failure") {
      context.strokeStyle = "#ff6b6b";
      context.lineWidth = 6;
    } else {
      context.strokeStyle = "rgba(154, 208, 255, 0.85)";
      context.lineWidth = 5;
    }
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(debris.connection.x, debris.connection.y);
    context.lineTo(pointerX, pointerY);
    context.stroke();
    if (typeof context.restore === "function") {
      context.restore();
    }
  }
  function drawYoungWhaleTowLine(context, snapshot) {
    if (!snapshot.connected) {
      return;
    }
    var debris = host.youngWhaleDebrisById(snapshot.activeDebrisId);
    if (debris === null) {
      return;
    }
    var startX = debris.connection.x;
    var startY = debris.connection.y;
    var endX = YoungWhale.GupHook.x;
    var endY = YoungWhale.GupHook.y;
    if (snapshot.stage === "towing") {
      var geometry = youngWhaleTowingGeometry(snapshot);
      if (geometry !== null) {
        startX = geometry.debrisConnection.x;
        startY = geometry.debrisConnection.y;
        endX = geometry.hookCenter.x;
        endY = geometry.hookCenter.y;
      }
    }
    if (typeof context.save === "function") {
      context.save();
    }
    context.strokeStyle = "rgba(154, 208, 255, 0.9)";
    context.lineWidth = 6;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(endX, endY);
    context.stroke();
    if (typeof context.restore === "function") {
      context.restore();
    }
  }
  function drawYoungWhaleActiveMarkers(context, snapshot) {
    if (snapshot.stage === "connection") {
      var debris = host.youngWhaleDebrisById(snapshot.activeDebrisId);
      if (debris === null) {
        return;
      }
      var startRadius =
        snapshot.helpLevel >= 2
          ? YoungWhale.Constants.assistedConnectionStartRadius
          : YoungWhale.Constants.connectionStartRadius;
      var hookRadiusMarker =
        snapshot.helpLevel >= 2
          ? YoungWhale.Constants.assistedHookRadius
          : YoungWhale.Constants.hookRadius;
      context.beginPath();
      context.arc(debris.connection.x, debris.connection.y, startRadius + 6, 0, Math.PI * 2);
      context.fillStyle = "rgba(255, 209, 102, 0.25)";
      context.fill();
      context.beginPath();
      context.arc(debris.connection.x, debris.connection.y, startRadius, 0, Math.PI * 2);
      context.strokeStyle = "#ffffff";
      context.lineWidth = 3;
      context.stroke();
      context.beginPath();
      context.arc(YoungWhale.GupHook.x, YoungWhale.GupHook.y, hookRadiusMarker, 0, Math.PI * 2);
      context.strokeStyle = "#ffffff";
      context.lineWidth = 3;
      context.stroke();
    }
    if (snapshot.stage === "towing") {
      var gupRadius =
        snapshot.helpLevel >= 2
          ? YoungWhale.Constants.assistedGupHitRadius
          : YoungWhale.Constants.gupHitRadius;
      var center =
        snapshot.currentGupCenter === null
          ? YoungWhale.GupStart
          : snapshot.currentGupCenter;
      context.beginPath();
      context.arc(center.x, center.y, gupRadius, 0, Math.PI * 2);
      context.strokeStyle = "#ffffff";
      context.lineWidth = 3;
      context.stroke();
    }
  }
  function drawYoungWhaleAssistedGuide(context, snapshot) {
    var debris = host.youngWhaleDebrisById(snapshot.activeDebrisId);
    if (debris === null) {
      return;
    }
    if (typeof context.save === "function") {
      context.save();
    }
    context.strokeStyle = "#ffd166";
    context.lineWidth = 4;
    context.lineCap = "round";
    if (typeof context.setLineDash === "function") {
      context.setLineDash([14, 12]);
    }
    if (snapshot.stage === "connection") {
      context.beginPath();
      context.moveTo(debris.connection.x, debris.connection.y);
      context.lineTo(YoungWhale.GupHook.x, YoungWhale.GupHook.y);
    } else if (snapshot.stage === "towing") {
      context.beginPath();
      context.moveTo(YoungWhale.GupStart.x, YoungWhale.GupStart.y);
      context.lineTo(debris.safeSpot.x, debris.safeSpot.y);
    }
    context.stroke();
    if (typeof context.restore === "function") {
      context.restore();
    }
  }
  function drawYoungWhaleWhale(context, snapshot) {
    var count = snapshot.completedDebrisIds.length;
    var x = 1040;
    var y = 410;
    if (count >= 2) {
      x = 1000;
      y = 400;
    }
    if (snapshot.complete) {
      x = 880;
      y = 330;
    }
    context.beginPath();
    context.arc(x, y, 66, 0, Math.PI * 2);
    context.fillStyle = "#5b8fbc";
    context.fill();
    context.beginPath();
    context.arc(x, y - 66, 34, 0, Math.PI * 2);
    context.fillStyle = "#7aa9d4";
    context.fill();
    if (count >= 1) {
      context.beginPath();
      context.arc(x - 12, y - 8, 7, 0, Math.PI * 2);
      context.fillStyle = "#0a1e33";
      context.fill();
      context.beginPath();
      context.arc(x - 12, y + 18, 7, 0, Math.PI * 2);
      context.fillStyle = "#0a1e33";
      context.fill();
    } else {
      context.beginPath();
      context.arc(x - 10, y - 8, 3, 0, Math.PI * 2);
      context.fillStyle = "#0a1e33";
      context.fill();
      context.beginPath();
      context.arc(x - 10, y + 18, 3, 0, Math.PI * 2);
      context.fillStyle = "#0a1e33";
      context.fill();
    }
  }
  function renderYoungWhaleFrame(pointerX, pointerY) {
    var canvas = host.resolvePaintCanvas();
    var context = host.resolvePaintContext();
    if (!canvas || !context) {
      return;
    }
    if (typeof context.clearRect !== "function") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (!YoungWhale) {
      return;
    }
    var width = canvas.width;
    var height = canvas.height;
    if (typeof width !== "number" || typeof height !== "number") {
      return;
    }
    var snapshot = YoungWhale.getSnapshot();
    context.clearRect(0, 0, width, height);
    var layout = null;
    if (Terrain && typeof Terrain.getLayout === "function") {
      layout = Terrain.getLayout(host.getActiveRescueSequence().missionId);
    }
    var palette = host.getTerrainPalettes()["coral-reef"];
    if (layout && layout.environment && host.getTerrainPalettes()[layout.environment]) {
      palette = host.getTerrainPalettes()[layout.environment];
    }
    drawRescueSiteBackground(context, width, height, palette);
    drawYoungWhaleWhale(context, snapshot);
    drawYoungWhaleGup(context, snapshot);
    drawYoungWhaleHook(context, snapshot);
    drawYoungWhaleDebris(context, snapshot);
    drawYoungWhaleSafeSpot(context, snapshot);
    drawYoungWhaleConnectionLine(context, snapshot, pointerX, pointerY);
    drawYoungWhaleTowLine(context, snapshot);
    drawYoungWhaleActiveMarkers(context, snapshot);
    if (snapshot.helpLevel >= 3) {
      drawYoungWhaleAssistedGuide(context, snapshot);
    }
    host.presentPaintFrame();
  }

  root.Drawing = {
    init: init,
    renderSeaTurtleFrame: renderSeaTurtleFrame,
    renderLegacySeaTurtleFrame: renderLegacySeaTurtleFrame,
    renderCrabFrame: renderCrabFrame,
    renderYoungWhaleFrame: renderYoungWhaleFrame,
    drawRescueSiteBackground: drawRescueSiteBackground,
  };
})();
