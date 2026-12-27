import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const parse = async path => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
const { choices } = await parse(new URL('../contract.json', import.meta.url));
export const ids = Object.keys(choices);
const memory = Object.fromEntries(ids.map(id => [id, Object.keys(choices[id])[0]]));
const chapters = ['P00', ...Array.from({length: 15}, (_, i) => 'C' + String(i+1).padStart(2, '0'))];
const endings = ['E1','E2','E3','E4','E5','E6','E7'];
export const routes = {
  E1: {...memory},
  E2: {...memory, D01:'check', D02:'wear', D03:'look', D04:'ask', D05:'listen',
       D06:'some', D07:'mediate', D08:'speak', D09:'walk', D12:'talk', D13:'help', D14:'keep'},
  E3: {...memory, D06:'guess', D08:'care', D11:'text', D14:'keep'},
  E4: {...memory, D06:'you', D10:'stay', D11:'text', D14:'keep'},
  E5: {...memory, D10:'stay', D14:'keep'},
  E6: {...memory, D06:'you', D12:'space', D13:'away', D14:'group'},
  E7: {},
};
export function expectedEnding(a) {
  if (a.D12==='space' && a.D13==='away' && a.D14==='group') return 'E6';
  if (a.D11==='dinner' && a.D12==='talk' && a.D14==='keep') return 'E2';
  if (a.D06==='you' || a.D12==='talk') return 'E4';
  if (a.D10==='stay') return 'E5';
  return a.D14==='keep' ? 'E3' : 'E1';
}

export async function readScenes(root='dist') {
  const scenes = (await Promise.all([1,2,3].map(y => parse(resolve(root,'story','y'+y,'scenes.json'))))).flat();
  assert.deepEqual(scenes.map(s=>s.id).sort(), [...chapters,...endings].sort());
  return Object.fromEntries(scenes.map(s=>[s.id,s]));
}

// Independent of the runtime. Keep source offsets even when branches remove dialogue.
export function project(scenes, answers, exit=false) {
  const route = ids.every(key=>answers[key]===memory[key]) ? 'original' : 'rewrite';
  const path = exit ? ['P00','E7'] : [...chapters,expectedEnding(answers)];
  const position = [];
  const chosen = {};
  let bg;
  for (const scene of path) {
    for (const [line, cue] of scenes[scene].lines.entries()) {
      if (Object.entries(cue.when ?? {}).some(([key,val]) =>
        ![val].flat().includes(key==='route' ? route : chosen[key]))) continue;
      bg = cue.bg || bg;
      position.push({scene,line,bg,cue});
      if (cue.choice) chosen[cue.choice] = answers[cue.choice];
    }
  }
  assert.deepEqual(chosen, answers);
  assert.equal(position.filter(p=>p.cue.seat).length,1);
  assert.deepEqual([...new Set(position.map(p=>p.scene))],path);
  return position;
}

export function audit(scenes) {
  const all = Object.values(scenes).flatMap(s=>s.lines);
  const count = all.reduce((n,c)=>n+(c.text.match(/\p{Script=Han}/gu)?.length ?? 0),0);
  assert.ok(count>=12000,'全库汉字少于 12000');
  assert.deepEqual(chapters.flatMap(id=>scenes[id].lines.map(c=>c.choice).filter(Boolean)),ids);
  const feedback = {};
  for (const id of ids) {
    const options = Object.keys(choices[id]);
    const responses = new Set();
    feedback[id] = {};
    for (const option of options) {
      assert.ok(Object.values(routes).some(route=>route[id]===option), '未覆盖选项 '+id+' '+option);
      const trail = project(scenes,{...memory,[id]:option});
      const prompt = trail.findIndex(p=>p.cue.choice===id);
      assert.notEqual(prompt,-1,id);
      const reply = trail[prompt+1];
      assert.ok(reply?.cue.when?.[id], '未找到即时反馈 '+id+' '+option);
      responses.add([reply.cue.who,reply.cue.text].join(' '));
      const later = trail.slice(prompt+2).filter(p=>p.cue.when?.[id]);
      const last = later.at(-1);
      feedback[id][option] = {
        immediate: [reply.scene,reply.line],
        lastConditional: last ? [last.scene,last.line] : null,
        ending: trail.at(-1).scene,
      };
    }
    assert.equal(responses.size,options.length,'重复反馈 '+id);
  }
  const coverage = {};
  for (const [ending,answers] of Object.entries(routes)) {
    const trail = project(scenes,answers,ending==='E7');
    assert.equal(trail.at(-1).scene,ending);
    assert.equal(trail.filter(p=>p.cue.choice).length,ending==='E7'?0:14);
    for (const {scene,cue,bg} of trail) {
      if (answers.D11==='text' && scene==='C13') assert.notEqual(bg,'steak','消息支误用餐桌');
      if (scene<'C14' || scene==='P00') assert.doesNotMatch(cue.text,/八百元|八百块|800元|欠款/);
      if (answers.D06==='you' && scene!=='P00' && scene>'C08')
        assert.doesNotMatch(cue.text,/我从没(?:有)?(?:向她)?(?:表白|说过)/);
    }
    coverage[ending] = {lines:trail.length, warnings:trail.filter(p=>p.cue.warning).length};
  }
  return {han:count,lines:all.length,coverage,feedback};
}
// Exercise the shipped state machine against the projection, including simultaneous ending conditions.
export function exercise(story, scenes) {
  let runs = 0, rewinds = 0;
  const totals = {};
  function run(answers,exit=false,checkSaves=false) {
    const trail = project(scenes,answers,exit);
    const state = story.start();
    const prompts = [];
    for (const {scene,line,cue,bg} of trail) {
      if (state.scene!==scene || state.line!==line || state.screen!=='play')
        assert.fail(JSON.stringify({answers,expected:[scene,line],actual:[state.scene,state.line]}));
      assert.equal(story.background(state).split('#')[0],'./media/'+bg+'.svg');
      if (checkSaves && cue.choice) {
        assert.deepEqual(story.restore(state),state);
        prompts.push(structuredClone(state));
      }
      const action = cue.seat ? (exit?'exit':'seat') : cue.choice ? 'choose' : 'next';
      assert.ok(story.step(state,action,answers[cue.choice]));
    }
    assert.equal(state.screen,'credits');
    assert.deepEqual(state.choices,answers);
    assert.equal(story.original(answers),!exit && ids.every(key=>answers[key]===memory[key]));
    if (checkSaves) assert.deepEqual(story.restore(state),state);
    totals[state.scene] = (totals[state.scene] || 0)+1;
    for (const prompt of prompts.reverse()) {
      assert.ok(story.rewind(state,prompt.history.length));
      assert.deepEqual(state,prompt);
      rewinds++;
    }
    runs++;
  }
  for (const [id,answers] of Object.entries(routes)) run(answers,id==='E7',true);
  const axes = ['D06','D10','D11','D12','D13','D14'];
  function enumerate(a,depth) {
    if (depth===axes.length) return run(a);
    const key = axes[depth];
    for (const option of Object.keys(choices[key])) enumerate({...a,[key]:option},depth+1);
  }
  enumerate(memory,0);
  return {runs,rewinds,totals};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const scenes = await readScenes(process.argv[2]);
  const root = resolve(process.argv[2] || 'dist');
  const { pathToFileURL } = await import('node:url');
  const { createStory } = await import(pathToFileURL(resolve(root,'engine','story.js')).href);
  const story = createStory(Object.values(scenes),{choices});
  console.log(JSON.stringify({...audit(scenes),engine:exercise(story,scenes)},null,2));
}
