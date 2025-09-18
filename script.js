// script.js - Lógica para la calculadora gráfica del método gráfico
// Requiere: Plotly.js (incluido en index.html)
// Autor: generado para usuario — funcional, listo para ejecutar localmente.

// ---------------------- Helpers matemáticos -----------------------
const EPS = 1e-9;

function nearlyEqual(a,b,tol=1e-8){
  return Math.abs(a-b) <= tol;
}

// Solve 2x2 linear system:
// a1 x + b1 y = c1
// a2 x + b2 y = c2
// returns {x,y} or null if parallel
function intersectLines(a1,b1,c1,a2,b2,c2){
  const det = a1*b2 - a2*b1;
  if (Math.abs(det) < EPS) return null;
  const x = (c1*b2 - c2*b1)/det;
  const y = (a1*c2 - a2*c1)/det;
  return {x,y};
}

// Check if point satisfies constraint object {a,b,op,c}
function satisfies(pt, cons){
  const val = cons.a * pt.x + cons.b * pt.y;
  if (cons.op === '<=') return val <= cons.c + 1e-7;
  if (cons.op === '>=') return val >= cons.c - 1e-7;
  if (cons.op === '=') return Math.abs(val - cons.c) <= 1e-7;
  return false;
}

// Compute convex hull (Andrew monotone chain), input array of {x,y}, returns hull counterclockwise
function convexHull(points){
  if (points.length <= 1) return points.slice();
  // sort by x then y
  const pts = points.slice().sort((p,q)=> p.x === q.x ? p.y - q.y : p.x - q.x);
  const cross = (o,a,b) => (a.x - o.x)*(b.y - o.y) - (a.y - o.y)*(b.x - o.x);
  const lower = [];
  for (const p of pts){
    while (lower.length >=2 && cross(lower[lower.length-2], lower[lower.length-1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length-1; i>=0; i--){
    const p = pts[i];
    while (upper.length >=2 && cross(upper[upper.length-2], upper[upper.length-1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

// Unique point with tolerance
function uniqPoints(points){
  const out = [];
  for (const p of points){
    if (!out.some(q=> nearlyEqual(p.x,q.x,1e-6) && nearlyEqual(p.y,q.y,1e-6))) out.push(p);
  }
  return out;
}

// ---------------------- DOM helpers -----------------------
const constraintsList = document.getElementById('constraints-list');
const addBtn = document.getElementById('add-constraint');
const plotBtn = document.getElementById('plot-btn');
const clearAllBtn = document.getElementById('clear-all');
const statusDiv = document.getElementById('status');
const exportBtn = document.getElementById('export-csv');

function createConstraintRow(a=1,b=0,op='<=',c=10){
  const wrapper = document.createElement('div');
  wrapper.className = 'constraint';
  wrapper.innerHTML = `
    <input type="number" class="a" step="any" value="${a}" title="Coeficiente a (x)"/>
    <span>x +</span>
    <input type="number" class="b" step="any" value="${b}" title="Coeficiente b (y)"/>
    <span>y</span>
    <select class="op">
      <option value="<=" ${op==='<'||op==='<=' ? 'selected' : ''}>≤</option>
      <option value=">=" ${op==='>=' ? 'selected' : ''}>≥</option>
      <option value="=" ${op==='=' ? 'selected' : ''}>=</option>
    </select>
    <input type="number" class="c" step="any" value="${c}" title="Constante c"/>
    <button class="remove" title="Eliminar">×</button>
  `;
  wrapper.querySelector('.remove').addEventListener('click', ()=> wrapper.remove());
  return wrapper;
}

// initialize with two default constraints
function initConstraints(){
  constraintsList.innerHTML = '';
  constraintsList.appendChild(createConstraintRow(1,0,'<=',8));   // x <= 8
  constraintsList.appendChild(createConstraintRow(0,1,'<=',6));   // y <= 6
  constraintsList.appendChild(createConstraintRow(1,1,'<=',10));  // x+y <=10
}
initConstraints();

addBtn.addEventListener('click', ()=>{
  constraintsList.appendChild(createConstraintRow(1,0,'<=',5));
});

clearAllBtn.addEventListener('click', ()=>{
  constraintsList.innerHTML = '';
  status('Restricciones eliminadas', 2000);
});

function status(msg, timeout=0){
  statusDiv.textContent = msg;
  if (timeout>0) setTimeout(()=> statusDiv.textContent = '', timeout);
}

// ---------------------- Core: calcular y graficar -----------------------
function readConstraints(){
  const items = Array.from(constraintsList.querySelectorAll('.constraint'));
  const constraints = [];
  for (const it of items){
    const a = parseFloat(it.querySelector('.a').value);
    const b = parseFloat(it.querySelector('.b').value);
    let op = it.querySelector('.op').value;
    const c = parseFloat(it.querySelector('.c').value);
    if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c)){
      throw new Error('Valores de a, b, c deben ser numéricos');
    }
    // standardize op
    if (op === '<=' || op === '≤') op = '<=';
    if (op === '>=' || op === '≥') op = '>=';
    constraints.push({a,b,op,c});
  }
  return constraints;
}

// Add intersections of each line with viewport rectangle edges
function lineRectIntersections(cons, xmin,xmax,ymin,ymax){
  const pts = [];
  // rectangle edges: x=xmin, x=xmax, y=ymin, y=ymax
  for (const c of cons){
    // with vertical edges x = xmin and x = xmax -> solve for y if b != 0
    if (Math.abs(c.b) > EPS){
      const y1 = (c.c - c.a * xmin) / c.b;
      if (y1 >= ymin - 1e-8 && y1 <= ymax + 1e-8) pts.push({x:xmin,y:y1});
      const y2 = (c.c - c.a * xmax) / c.b;
      if (y2 >= ymin - 1e-8 && y2 <= ymax + 1e-8) pts.push({x:xmax,y:y2});
    }
    // with horizontal edges y = ymin and y = ymax -> solve for x if a != 0
    if (Math.abs(c.a) > EPS){
      const x1 = (c.c - c.b * ymin) / c.a;
      if (x1 >= xmin - 1e-8 && x1 <= xmax + 1e-8) pts.push({x:x1,y:ymin});
      const x2 = (c.c - c.b * ymax) / c.a;
      if (x2 >= xmin - 1e-8 && x2 <= xmax + 1e-8) pts.push({x:x2,y:ymax});
    }
  }
  return pts;
}

// Main compute feasible region
function computeFeasibleRegion(constraints, viewport){
  const {xmin,xmax,ymin,ymax} = viewport;
  const ptsCandidates = [];

  // 1) pairwise intersections of constraints boundaries
  for (let i=0;i<constraints.length;i++){
    for (let j=i+1;j<constraints.length;j++){
      const c1 = constraints[i];
      const c2 = constraints[j];
      const p = intersectLines(c1.a,c1.b,c1.c, c2.a,c2.b,c2.c);
      if (p){
        // only keep if inside extended reasonable box (to avoid infinite outliers)
        // but we will ultimately test full constraints
        if (isFinite(p.x) && isFinite(p.y)) ptsCandidates.push(p);
      }
    }
  }

  // 2) intersections with viewport edges (so unbounded regions can be clipped)
  const edgePts = lineRectIntersections(constraints, xmin,xmax,ymin,ymax);
  ptsCandidates.push(...edgePts);

  // 3) rectangle corners may be candidate feasible points
  ptsCandidates.push({x:xmin,y:ymin},{x:xmin,y:ymax},{x:xmax,y:ymin},{x:xmax,y:ymax});

  // unique
  let uniq = uniqPoints(ptsCandidates);

  // 4) filter points that satisfy every constraint
  const feasiblePts = uniq.filter(p => constraints.every(c => satisfies(p,c)));

  // 5) If region includes continuous area that doesn't include any pairwise intersections inside viewport (e.g. all constraints redundant), we can sample a grid to find feasible samples
  if (feasiblePts.length === 0){
    // sample 7x7 grid inside viewport for feasible samples
    const samples = [];
    const nx = 7, ny = 7;
    for (let i=0;i<nx;i++){
      for (let j=0;j<ny;j++){
        const x = xmin + (i/(nx-1))*(xmax-xmin);
        const y = ymin + (j/(ny-1))*(ymax-ymin);
        if (constraints.every(c=> satisfies({x,y},c))) samples.push({x,y});
      }
    }
    if (samples.length>0) uniq = uniq.concat(samples);
  }

  const allFeasible = uniqPoints(uniq.filter(p=> constraints.every(c => satisfies(p,c))));
  // If less than 3 points -> region may be a line/point/unbounded; still return points
  if (allFeasible.length === 0){
    return {points:[], hull:[], feasibleSample:[]};
  }

  // compute convex hull of feasible points
  const hull = convexHull(allFeasible);

  return {points: allFeasible, hull};
}

// Build traces for Plotly
function buildTraces(constraints, viewport, result){
  const {xmin,xmax,ymin,ymax} = viewport;
  const traces = [];

  // 1) lines for each constraint (plotted across viewport)
  const xA = xmin - (xmax-xmin)*0.2;
  const xB = xmax + (xmax-xmin)*0.2;
  constraints.forEach((c, idx)=>{
    const xs = [xA, xB];
    const ys = xs.map(x => {
      if (Math.abs(c.b) < EPS){
        // horizontal undefined y from a*x + b*y = c -> if b near 0 line vertical x = c/a
        return NaN;
      }
      return (c.c - c.a * x) / c.b;
    });
    // For vertical line a !=0 and b==0: plot vertical segment
    if (Math.abs(c.b) < EPS && Math.abs(c.a) > EPS){
      const x0 = c.c / c.a;
      traces.push({
        x: [x0, x0],
        y: [ymin - (ymax-ymin)*0.5, ymax + (ymax-ymin)*0.5],
        mode: 'lines',
        line: {dash:'dash', width:2},
        name: `L${idx+1}: ${c.a}x + ${c.b}y ${c.op} ${c.c}`
      });
    } else {
      traces.push({
        x: xs,
        y: ys,
        mode: 'lines',
        line: {width:2},
        name: `L${idx+1}: ${c.a}x + ${c.b}y ${c.op} ${c.c}`
      });
    }
  });

  // 2) feasible hull polygon
  if (result.hull && result.hull.length >= 3){
    const hx = result.hull.map(p=>p.x);
    const hy = result.hull.map(p=>p.y);
    // close polygon
    hx.push(result.hull[0].x); hy.push(result.hull[0].y);
    traces.push({
      x: hx,
      y: hy,
      fill: 'toself',
      fillcolor: 'rgba(37,99,235,0.16)',
      line: {width:0},
      mode: 'none',
      name: 'Región factible'
    });
  } else if (result.points && result.points.length > 0){
    // show feasible points if polygon not available
    traces.push({
      x: result.points.map(p=>p.x),
      y: result.points.map(p=>p.y),
      mode: 'markers',
      marker: {size:8,symbol:'circle'},
      name: 'Puntos factibles'
    });
  }

  // 3) intersection points between lines (labels)
  if (result.points && result.points.length>0){
    traces.push({
      x: result.points.map(p=>p.x),
      y: result.points.map(p=>p.y),
      mode: 'markers+text',
      marker: {size:6},
      text: result.points.map((p,i)=>`P${i+1} (${round(p.x)}, ${round(p.y)})`),
      textposition: 'top center',
      name: 'Intersecciones'
    });
  }

  return traces;
}

function round(v, d=4){
  return Math.round(v*Math.pow(10,d))/Math.pow(10,d);
}

// Export CSV
function exportCSV(points){
  if (!points || points.length === 0) {
    alert('No hay puntos factibles para exportar.');
    return;
  }
  let csv = 'x,y\n';
  for (const p of points) csv += `${p.x},${p.y}\n`;
  const blob = new Blob([csv], {type: 'text/csv'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'intersecciones_factibles.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------- UI interactivity ----------------------
function getViewport(){
  const xmin = parseFloat(document.getElementById('x-min').value);
  const xmax = parseFloat(document.getElementById('x-max').value);
  const ymin = parseFloat(document.getElementById('y-min').value);
  const ymax = parseFloat(document.getElementById('y-max').value);
  if (Number.isNaN(xmin) || Number.isNaN(xmax) || Number.isNaN(ymin) || Number.isNaN(ymax)) throw new Error('Rangos deben ser numéricos');
  if (xmin >= xmax || ymin >= ymax) throw new Error('Rango mínimo debe ser menor que máximo');
  return {xmin,xmax,ymin,ymax};
}

plotBtn.addEventListener('click', ()=>{
  try {
    const constraints = readConstraints();
    if (constraints.length === 0) { status('Añade al menos una restricción'); return; }
    const viewport = getViewport();
    // compute intersections between boundaries (pairwise)
    // We'll include all pairwise intersections regardless of viewport, then filter by constraints and by viewport clipping when plotting
    const result = computeFeasibleRegion(constraints, viewport);
    // Build Plotly traces
    const traces = buildTraces(constraints, viewport, result);

    const layout = {
      title: 'Método gráfico — región factible',
      xaxis: {range: [viewport.xmin, viewport.xmax], zeroline:true, title:'x'},
      yaxis: {range: [viewport.ymin, viewport.ymax], zeroline:true, title:'y', scaleanchor: 'x', scaleratio: 1},
      legend: {orientation:'h'},
      margin: {t:40,l:60,r:20,b:60},
      hovermode: 'closest',
      shapes: [],
    };

    // If constraints include equalities, show small highlight (optional)
    Plotly.react('plot', traces, layout, {displayModeBar:true});

    if ((!result.hull || result.hull.length < 3) && (!result.points || result.points.length === 0)){
      status('Región vacía o no hay puntos factibles en el viewport', 4000);
    } else {
      status('Gráfica generada', 2000);
    }

    // set export button data
    exportBtn.onclick = ()=> exportCSV(result.points);

  } catch (err){
    console.error(err);
    alert('Error: ' + err.message);
  }
});

// Initialize listeners for export and initial plot
exportBtn.addEventListener('click', ()=>{
  alert('Haz primero clic en "Graficar" para generar las intersecciones, luego usa Exportar.');
});

// initial plot
document.addEventListener('DOMContentLoaded', ()=> {
  // small delay so defaults render
  setTimeout(()=> plotBtn.click(), 120);
});
