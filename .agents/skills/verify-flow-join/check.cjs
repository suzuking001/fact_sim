const assert = require('node:assert/strict');
const { App, graph, source, node, at } = require('../../../mcp/scripts/flow-v2-test-harness.cjs');

function* tuples(values, length) {
  if (!length) {
    yield [];
    return;
  }
  for (const tail of tuples(values, length - 1)) {
    for (const value of values) yield [value, ...tail];
  }
}

// Assign ranks to the input offers and the sink opening. Skip only schedules
// with gaps so each ordering (including ties) occurs exactly once.
function* schedules(count) {
  const ranks = Array.from({ length: count + 1 }, (_, i) => i);
  for (const times of tuples(ranks, count + 1)) {
    if (new Set(times).size === Math.max(...times) + 1) yield times;
  }
}

function check(works, times) {
  const g = graph();
  const machine = node(g);
  const sink = node(g, 'sink');
  const model = App.FlowModel;
  const flow = model.empty();
  const join = model.add(flow, 'join');
  machine.addInput('inPort2', 'entity');
  if (works.length === 3) {
    machine.addInput('inPort3', 'entity');
    join.inputs.push({ id: 'inPort3' });
  }
  App.ensureBasicNodePortIds(machine);
  const sources = works.map(({ typeId }, slot) => {
    const input = model.add(flow, 'inPort', { portId: machine.inputs[slot].portId });
    model.connect(flow, input, join, 0, slot);
    const src = source(g, typeId, 1);
    src.connect(0, machine, slot);
    return src;
  });
  const output = model.add(flow, 'outPort', { portId: machine.outputs[0].portId });
  model.connect(flow, join, output);
  machine.properties.flow = flow;
  machine.connect(0, sink, 0);
  assert.deepEqual(model.validate(flow, machine), []);

  // Stage one real entity per source before exposing any input. Give the
  // display ID and type independent domains, as with copies from a Fork.
  const accept = machine.canAcceptEntityInput.bind(machine);
  machine.canAcceptEntityInput = () => false;
  at(g, 0);
  const ids = sources.map((src, slot) => {
    const entity = src.getOutputData(0);
    entity.id = works[slot].id;
    return entity.instanceId;
  });
  const receive = sink.canAcceptEntityInput.bind(sink);
  machine.canAcceptEntityInput = (slot, entity) => simNow() >= times[slot] && accept(slot, entity);
  sink.canAcceptEntityInput = (slot, entity) => simNow() >= times.at(-1) && receive(slot, entity);

  const match = works.every(work => work.typeId === works[0].typeId && work.id === works[0].id);
  const lastInput = Math.max(...times.slice(0, -1));
  const finish = Math.max(...times);
  const store = App.runtimeInstancesForGraph(g);
  for (let tick = 0; tick <= finish + 1; tick++) {
    at(g, tick);
    const merged = match && tick >= lastInput;
    const delivered = match && tick >= finish;
    const live = delivered ? [] : merged ? ids.slice(0, 1) : ids;
    const runtime = machine._flowRuntime;
    assert.equal(runtime.error, '');
    assert.equal(runtime.merged || 0, merged ? works.length - 1 : 0, 'consumed copies');
    assert.deepEqual([...store.instances.keys()].sort(), [...live].sort(), 'live instances');
    assert.equal(store.completed.length, Number(delivered), 'completion count');
    assert.deepEqual(sink._recv.map(row => [row.instanceId, row.t]),
      delivered ? [[ids[0], finish]] : [], 'sink identity and time');
  }
}

const domain = ['a', 'b'].flatMap(typeId => ['001', '002'].map(id => ({ typeId, id })));
let checked = 0;
for (const count of [2, 3]) {
  for (const times of schedules(count)) {
    for (const works of tuples(domain, count)) {
      try {
        check(works, times);
      } catch (error) {
        console.error({ works, offers: times.slice(0, -1), sinkOpens: times.at(-1), checked });
        throw error;
      }
      checked++;
    }
  }
}
assert.equal(checked, 5008);
console.log(`PASS: ${checked} Flow Join schedules and input combinations`);
