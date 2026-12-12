import { RoadGraph } from '../src/roadgraph.js';
import * as F from '../src/data/fort.js';
const g = new RoadGraph(F.ROADS);
console.log('nodes', g.nodes.length, 'edges', g.edges.length, 'signals', g.signals.length);
for (const s of g.signals) console.log(Math.round(s.node.x), Math.round(s.node.z), s.approaches.map(a => a.edge.name + ':' + a.phase).join(', '));
console.log(g.nodes.filter(n => n.edges.length === 1).length, 'dead ends');
