// Volumen+ PC — motor turbo profesional (AudioWorklet).
// Normalizador de sonoridad (LUFS, ITU-R BS.1770) → compresor multibanda suave (3 bandas, Linkwitz-Riley)
// → limitador de pico real (true-peak, sobremuestreo 4x) con anticipación de 7 ms. Nunca pasa del techo.
// Este archivo sirve de dos formas: como módulo del AudioWorklet (extensión) y como <script> normal
// (app de escritorio), que guarda el código en VP_MOTOR_FUENTE para cargarlo desde un Blob.
'use strict';
(function () {
  function definir() {
    const FS = sampleRate;
    const dbALin = d => Math.pow(10, d / 20);
    const linADb = x => (x > 1e-12 ? 20 * Math.log10(x) : -240);
    const coefT = seg => 1 - Math.exp(-1 / (Math.max(seg, 1e-5) * FS));   // suavizado por muestra

    // ---- filtros biquad (Transposed Direct Form II) ----
    function rbj(tipo, f, q) {
      const w = 2 * Math.PI * f / FS, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
      let b0, b1, b2;
      const a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
      if (tipo === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; }
      else if (tipo === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; }
      else { b0 = 1 - al; b1 = -2 * cw; b2 = 1 + al; }   // pasatodo
      return new Float64Array([b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]);
    }
    function kWeighting() {   // pre-filtro BS.1770 (para cualquier frecuencia de muestreo)
      let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
      let K = Math.tan(Math.PI * f0 / FS);
      const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
      let a0 = 1 + K / Q + K * K;
      const p = new Float64Array([(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0,
        2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]);
      f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / FS);
      a0 = 1 + K / Q + K * K;
      const r = new Float64Array([1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]);
      return [p, r];
    }
    // estado: Float64Array(2) por filtro y canal
    function bq(c, z, x) {
      const y = c[0] * x + z[0];
      z[0] = c[1] * x - c[3] * y + z[1];
      z[1] = c[2] * x - c[4] * y;
      return y;
    }

    // ---- interpolador 4x para el pico real (sinc con ventana de Kaiser, 16 tomas por fase: error < 0,2 dB hasta 20 kHz) ----
    const TOMAS = 16, MEDIO = TOMAS / 2;
    function bessel0(x) { let s = 1, t = 1; for (let k = 1; k < 30; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; } return s; }
    const FASES = [1, 2, 3].map(fase => {
      const h = new Float64Array(TOMAS), beta = 5, I0b = bessel0(beta);
      let suma = 0;
      for (let k = 0; k < TOMAS; k++) {
        const t = (k - MEDIO + 1) - fase / 4;            // distancia a la muestra (en muestras)
        const sinc = Math.abs(t) < 1e-9 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
        const u = t / (MEDIO + 0.5);
        const win = Math.abs(u) >= 1 ? 0 : bessel0(beta * Math.sqrt(1 - u * u)) / I0b;
        h[k] = sinc * win; suma += h[k];
      }
      for (let k = 0; k < TOMAS; k++) h[k] /= suma;
      return h;
    });

    class Turbo extends AudioWorkletProcessor {
      constructor(opciones) {
        super();
        this.cfg = { sonoridad: -11, techo: -2, comp: true, entrada: 0 };
        const po = opciones && opciones.processorOptions;
        if (po && po.cfg) Object.assign(this.cfg, po.cfg);   // ajustes desde el primer instante
        // normalizador
        const [p, r] = kWeighting();
        this.kp = p; this.kr = r;
        this.zk = [0, 1].map(() => [new Float64Array(2), new Float64Array(2)]);
        this.potS = Math.pow(10, (-14 + 0.691) / 10);    // sonoridad corta (~3 s), arranca en -14 LUFS
        this.potM = this.potS;                           // momentánea (~0,4 s), para la compuerta
        this.cS = coefT(1.5); this.cM = coefT(0.2);
        this.gNorm = 0;                                  // dB
        this.cBaja = 1 - Math.exp(-128 / (1.2 * FS));     // por bloque: baja en ~1,2 s
        this.cSube = 1 - Math.exp(-128 / (4.0 * FS));     // sube en ~4 s (nunca "bombea")
        // multibanda: cortes en 150 Hz y 4,5 kHz
        const f1 = 150, f2 = Math.min(4500, FS * 0.4), q = Math.SQRT1_2;
        this.cLp1 = rbj('lp', f1, q); this.cHp1 = rbj('hp', f1, q);
        this.cLp2 = rbj('lp', f2, q); this.cHp2 = rbj('hp', f2, q); this.cAp2 = rbj('ap', f2, q);
        this.zx = [0, 1].map(() => Array.from({ length: 9 }, () => new Float64Array(2)));
        // Compresión suave: el umbral de cada banda va relativo al nivel real del programa (rel), así solo
        // trabaja unos dB en los golpes y no aplasta la música.
        //          umbral rel. dB, relación, rodilla, ataque s, relajación s
        this.bandas = [
          { rel: -2, thr: -20, ratio: 8.0, knee: 6, at: coefT(0.002), re: coefT(0.120), mk: 0, env: 0, gr: 0, pico: true }, // graves: controla el golpe del bombo en su banda (así las voces no se "agachan")
          { rel: 1, thr: -20, ratio: 1.6, knee: 10, at: coefT(0.012), re: coefT(0.160), mk: 0, env: 0, gr: 0 },  // medios: voces al frente
          { rel: -5, thr: -26, ratio: 2.5, knee: 8, at: coefT(0.004), re: coefT(0.090), mk: 0, env: 0, gr: 0 },   // agudos: doma el brillo
        ];
        this.trim = 1.0;                                  // corrección lenta medida a la salida (dB)
        this.potOS = this.potS;
        this.cTrim = 128 / (8 * FS);
        // limitador
        this.L = Math.max(16, Math.round(0.007 * FS));   // anticipación 7 ms
        this.hist = [new Float64Array(2 * TOMAS), new Float64Array(2 * TOMAS)]; this.hp = 0;   // duplicada: se lee sin módulo
        this.retraso = this.L + MEDIO;                     // retardo total del audio
        this.lineaN = this.retraso + 2;
        this.linea = [new Float32Array(this.lineaN), new Float32Array(this.lineaN)]; this.li = 0;
        this.dqV = new Float64Array(this.L + 2); this.dqI = new Float64Array(this.L + 2);
        this.dqH = 0; this.dqT = 0; this.dqN = this.L + 2; this.n = 0;
        this.caja = new Float64Array(this.L); this.ci = 0; this.cajaSuma = this.L;
        for (let i = 0; i < this.L; i++) this.caja[i] = 1;
        this.gPrevReq = 1; this.gLim = 1; this.cRel = coefT(0.15);
        // medición
        this.m = { pico: 0, grLim: 1, potOut: 0, nOut: 0, bloques: 0 };
        this.zo = [0, 1].map(() => [new Float64Array(2), new Float64Array(2)]);
        this.port.onmessage = e => {
          const d = e.data || {};
          if (d.cfg) Object.assign(this.cfg, d.cfg);
          if (d.bandas) d.bandas.forEach((v, i) => { const b = this.bandas[i]; if (!b) return;
            if (v.rel !== undefined) b.rel = v.rel; if (v.ratio) b.ratio = v.ratio;
            if (v.at) b.at = coefT(v.at); if (v.re) b.re = coefT(v.re); if (v.pico !== undefined) b.pico = !!v.pico;
            if (v.knee) b.knee = v.knee; });
          if (d.relajacion) this.cRel = coefT(d.relajacion);
        };
      }

      process(inputs, outputs) {
        const ent = inputs[0], sal = outputs[0];
        if (!sal || !sal.length) return true;
        const n = sal[0].length;
        const inL = ent && ent[0] ? ent[0] : null, inR = ent && ent[1] ? ent[1] : inL;
        const outL = sal[0], outR = sal[1] || sal[0];
        const cfg = this.cfg, techo = dbALin(cfg.techo);
        const kp = this.kp, kr = this.kr, zk = this.zk;
        // 1) sonoridad de entrada (K-weighting)
        let sumaBloque = 0;
        for (let i = 0; i < n; i++) {
          const l = inL ? inL[i] : 0, r = inR ? inR[i] : 0;
          const kl = bq(kr, zk[0][1], bq(kp, zk[0][0], l));
          const kr2 = bq(kr, zk[1][1], bq(kp, zk[1][0], r));
          const pot = kl * kl + kr2 * kr2;
          this.potS += (pot - this.potS) * this.cS;
          this.potM += (pot - this.potM) * this.cM;
          sumaBloque += pot;
        }
        const lufsS = -0.691 + 10 * Math.log10(this.potS + 1e-20);
        const lufsM = -0.691 + 10 * Math.log10(this.potM + 1e-20);
        const g0 = this.gNorm;
        if (cfg.sonoridad === null || cfg.sonoridad === undefined) {
          this.gNorm += (0 - this.gNorm) * this.cBaja;
        } else if (lufsM > -50 && lufsS > -60) {        // en silencio o pausa no se sube nada
          const lufsOS = -0.691 + 10 * Math.log10(this.potOS + 1e-20);
          this.trim = Math.max(-3, Math.min(4, this.trim + Math.max(-1, Math.min(1, cfg.sonoridad - lufsOS)) * this.cTrim * 8));
          const meta = Math.max(-12, Math.min(10, cfg.sonoridad - lufsS + this.trim));
          this.gNorm += (meta - this.gNorm) * (meta < this.gNorm ? this.cBaja : this.cSube);
        }
        const gA = dbALin(g0 + (cfg.entrada || 0)), gB = dbALin(this.gNorm + (cfg.entrada || 0));
        const usarComp = cfg.comp && cfg.sonoridad !== null && cfg.sonoridad !== undefined;
        const B = this.bandas, zx = this.zx;
        if (usarComp) { const prog = lufsS + this.gNorm; for (const b of B) b.thr = prog + b.rel; }   // umbral = nivel real del programa + rel
        const h1 = FASES[0], h2 = FASES[1], h3 = FASES[2];
        let picoBloque = 0, grMin = 1;
        for (let i = 0; i < n; i++) {
          const g = gA + (gB - gA) * (i / n);
          let l = (inL ? inL[i] : 0) * g, r = (inR ? inR[i] : 0) * g;
          // 2) compresor multibanda
          if (usarComp) {
            const zL = zx[0], zR = zx[1];
            const loL = bq(this.cAp2, zL[2], bq(this.cLp1, zL[1], bq(this.cLp1, zL[0], l)));
            const loR = bq(this.cAp2, zR[2], bq(this.cLp1, zR[1], bq(this.cLp1, zR[0], r)));
            const reL = bq(this.cHp1, zL[4], bq(this.cHp1, zL[3], l));
            const reR = bq(this.cHp1, zR[4], bq(this.cHp1, zR[3], r));
            const miL = bq(this.cLp2, zL[6], bq(this.cLp2, zL[5], reL));
            const miR = bq(this.cLp2, zR[6], bq(this.cLp2, zR[5], reR));
            const hiL = bq(this.cHp2, zL[8], bq(this.cHp2, zL[7], reL));
            const hiR = bq(this.cHp2, zR[8], bq(this.cHp2, zR[7], reR));
            const gl = this.banda(B[0], loL, loR), gm = this.banda(B[1], miL, miR), gh = this.banda(B[2], hiL, hiR);
            l = loL * gl + miL * gm + hiL * gh;
            r = loR * gl + miR * gm + hiR * gh;
          }
          // 3) limitador de pico real
          const hL = this.hist[0], hR = this.hist[1];
          const p = this.hp; hL[p] = l; hR[p] = r; hL[p + TOMAS] = l; hR[p + TOMAS] = r;
          const o = this.hp = (p + 1) % TOMAS;            // hL[o .. o+TOMAS-1]: de la más vieja a la más nueva
          // muestra central (MEDIO) y los 3 puntos intermedios entre ella y la siguiente
          let tp = Math.max(Math.abs(hL[o + MEDIO - 1]), Math.abs(hR[o + MEDIO - 1]));
          for (let f = 0; f < 3; f++) {
            const h = f === 0 ? h1 : f === 1 ? h2 : h3;
            let aL = 0, aR = 0;
            for (let k = 0; k < TOMAS; k++) { aL += h[k] * hL[o + k]; aR += h[k] * hR[o + k]; }
            const v = Math.max(Math.abs(aL), Math.abs(aR));
            if (v > tp) tp = v;
          }
          tp *= 1.05;                                     // margen de 0,4 dB: cubre lo que cae entre puntos 4x
          const gReq0 = tp > techo ? techo / tp : 1;
          const gReq = Math.min(gReq0, this.gPrevReq); this.gPrevReq = gReq0;
          // mínimo deslizante (ventana L) con cola monótona
          const idx = this.n++;
          while (this.dqT !== this.dqH && this.dqV[(this.dqT - 1 + this.dqN) % this.dqN] >= gReq) this.dqT = (this.dqT - 1 + this.dqN) % this.dqN;
          this.dqV[this.dqT] = gReq; this.dqI[this.dqT] = idx; this.dqT = (this.dqT + 1) % this.dqN;
          while (this.dqI[this.dqH] <= idx - this.L) this.dqH = (this.dqH + 1) % this.dqN;
          const gMin = this.dqV[this.dqH];
          // promedio de caja (ventana L): ataque suave que llega justo a tiempo
          this.cajaSuma += gMin - this.caja[this.ci]; this.caja[this.ci] = gMin; this.ci = (this.ci + 1) % this.L;
          if (this.ci === 0) { let s = 0; for (let k = 0; k < this.L; k++) s += this.caja[k]; this.cajaSuma = s; }
          const objetivo = Math.min(1, this.cajaSuma / this.L);
          if (objetivo < this.gLim) this.gLim = objetivo;
          else this.gLim += (objetivo - this.gLim) * this.cRel;
          if (this.gLim < grMin) grMin = this.gLim;
          // línea de retardo: la ganancia calculada ahora es la de la muestra que entró L-1+MEDIO muestras atrás
          const li = this.li, lnL = this.linea[0], lnR = this.linea[1];
          const lec = (li - (this.L - 1) - MEDIO + this.lineaN * 2) % this.lineaN;
          lnL[li] = l; lnR[li] = r; this.li = (li + 1) % this.lineaN;
          let oL = lnL[lec] * this.gLim, oR = lnR[lec] * this.gLim;
          // seguro final (casi nunca actúa)
          if (oL > techo) oL = techo; else if (oL < -techo) oL = -techo;
          if (oR > techo) oR = techo; else if (oR < -techo) oR = -techo;
          outL[i] = oL; if (outR !== outL) outR[i] = oR;
          const a = Math.max(Math.abs(oL), Math.abs(oR)); if (a > picoBloque) picoBloque = a;
          const kl = bq(kr, this.zo[0][1], bq(kp, this.zo[0][0], oL)), kr3 = bq(kr, this.zo[1][1], bq(kp, this.zo[1][0], oR));
          const po = kl * kl + kr3 * kr3;
          this.m.potOut += po; this.m.nOut++; this.potOS += (po - this.potOS) * this.cS;
        }
        // medición (unas 10 veces por segundo)
        const m = this.m;
        if (picoBloque > m.pico) m.pico = picoBloque;
        if (grMin < m.grLim) m.grLim = grMin;
        if (++m.bloques * n >= FS / 10) {
          this.port.postMessage({
            picoDb: linADb(m.pico), limDb: linADb(m.grLim),
            compDb: [B[0].gr, B[1].gr, B[2].gr], lufsEntrada: lufsS,
            lufsSalida: -0.691 + 10 * Math.log10(m.potOut / Math.max(1, m.nOut) + 1e-20),
            normDb: this.gNorm, trimDb: this.trim,
          });
          m.pico = 0; m.grLim = 1; m.potOut = 0; m.nOut = 0; m.bloques = 0;
        }
        return true;
      }

      // compresor de una banda, estéreo enlazado, rodilla suave. Devuelve la ganancia lineal.
      banda(b, l, r) {
        const x = Math.max(l * l, r * r);
        b.env += (x - b.env) * (x > b.env ? b.at : b.re);
        // detector de pico (bajo: atrapa el golpe del bombo) o RMS (+3 dB = nivel de pico de un seno)
        const nivel = 10 * Math.log10(b.env + 1e-20) + (b.pico ? 0 : 3);
        const sobre = nivel - b.thr;
        let gr;
        if (2 * sobre < -b.knee) gr = 0;
        else if (2 * Math.abs(sobre) <= b.knee) gr = (1 / b.ratio - 1) * (sobre + b.knee / 2) * (sobre + b.knee / 2) / (2 * b.knee);
        else gr = (1 / b.ratio - 1) * sobre;
        b.gr = gr;
        return Math.pow(10, (gr + b.mk) / 20);
      }
    }
    registerProcessor('vp-turbo', Turbo);
  }

  if (typeof registerProcessor === 'function') definir();
  else (typeof self !== 'undefined' ? self : this).VP_MOTOR_FUENTE = '(' + definir.toString() + ')();';
})();
