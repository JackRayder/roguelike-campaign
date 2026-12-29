import test from "node:test";
import assert from "node:assert/strict";
import {phaseCue,warningCue,waveCue,inspectionCue,activationCue,bossCue,pullCue,defeatCue} from "../scripts/narration.mjs";
import {clampPanelPosition} from "../scripts/panel-motion.mjs";
test("atmospheric prompts follow approved milestones and warning escalation",()=>{
  for(const round of [1,6,11,15,16,18,21]){
    const c=phaseCue(round);assert.ok(c.narration&&c.hint);
  }
  assert.deepEqual(phaseCue(2),{});
  assert.notEqual(warningCue(3).narration,warningCue(5).narration);
  assert.notEqual(waveCue(5).narration,waveCue(16).narration);
  assert.ok(warningCue(21).hint.includes("количество"));
});
test("failed, normal and critical inspection clues, and four-tier electrical narration",()=>{
  const failed=inspectionCue(false),normal=inspectionCue(true,false,"crafting"),critical=inspectionCue(true,true,"crafting");
  assert.notEqual(failed.narration,normal.narration);assert.ok(critical.narration.includes("совместную работу"));
  assert.ok(!normal.narration.includes("совместную работу"));
  assert.notEqual(inspectionCue(true,false,"arcana").narration,normal.narration);
  assert.equal(new Set([1,2,3,4].map(n=>activationCue(n,n===4).narration)).size,4);
  assert.deepEqual(bossCue(0,false,1),{});
  assert.ok(pullCue(0,false).narration.includes("препятствие"));
  assert.ok(defeatCue().narration);
});
test("window clamping handles edges, viewport shrink and oversized panels",()=>{
  assert.deepEqual(clampPanelPosition(-100,-100,270,42,1280,720),{x:8,y:8});
  assert.deepEqual(clampPanelPosition(2000,2000,270,42,1280,720),{x:1002,y:670});
  assert.deepEqual(clampPanelPosition(120,250,470,600,1280,720),{x:120,y:112});
  assert.deepEqual(clampPanelPosition(100,100,480,800,400,700),{x:0,y:0});
});
