// Volumen+ PC — cadena de sonido (Web Audio). Se usa en la página de audio en segundo plano y en las pruebas.
// filtro de sub-bajo → ecualizador de 10 bandas → refuerzo → compresor suave → limitador → recorte suave → salida
// El limitador y el recorte suave aseguran que la salida nunca pase de -1 dBFS (-2 con Dolby): sube sin distorsionar.
'use strict';
(function (global) {
  const dbALin = db => Math.pow(10, db / 20);

  // El compresor de Chrome sube el volumen por su cuenta («maquillaje»). Se mide y se descuenta, para que
  // la potencia la decida solo el refuerzo y el limitador no empuje el sonido contra el recorte.
  const MAQUILLAJE_COMP = 4.99;                    // dB, con umbral -20, rodilla 12, relación 2.5
  const maquillajeLim = umbral => -0.57 * umbral;  // dB, relación 20 y rodilla 0 (medido en Chrome)

  // Curva de recorte suave (tanh): lineal hasta el 90 % del techo; solo redondea los picos rápidos que
  // se le escapan al limitador, sin pasar nunca del techo.
  function curvaRecorte(techoLin) {
    const n = 4096, c = new Float32Array(n), rodilla = 0.9 * techoLin;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1, ax = Math.abs(x);
      const y = ax <= rodilla ? ax : rodilla + (techoLin - rodilla) * Math.tanh((ax - rodilla) / (techoLin - rodilla));
      c[i] = Math.sign(x) * Math.min(y, techoLin);
    }
    return c;
  }

  function crearCadena(ctx, entrada, destino) {
    const corte = ctx.createBiquadFilter(); corte.type = 'highpass'; corte.Q.value = 0.707;
    const bandas = VP.CENTROS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking';
      b.frequency.value = i === 0 ? 45 : i === 9 ? 12000 : f;
      b.Q.value = 1.1;
      return b;
    });
    const refuerzo = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();      // pega el sonido (como un turbo)
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 2.5; comp.attack.value = 0.012; comp.release.value = 0.25;
    const sinMaqComp = ctx.createGain(); sinMaqComp.gain.value = dbALin(-MAQUILLAJE_COMP);
    const lim = ctx.createDynamicsCompressor();       // limitador: no deja pasar picos
    lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
    const sinMaqLim = ctx.createGain();
    const recorte = ctx.createWaveShaper(); recorte.oversample = '4x';
    const mojado = ctx.createGain(), seco = ctx.createGain(), salida = ctx.createGain();
    const medidor = ctx.createAnalyser(); medidor.fftSize = 2048;

    // camino con turbo
    entrada.connect(corte);
    let previo = corte;
    for (const b of bandas) { previo.connect(b); previo = b; }
    previo.connect(refuerzo); refuerzo.connect(comp); comp.connect(sinMaqComp); sinMaqComp.connect(lim);
    lim.connect(sinMaqLim); sinMaqLim.connect(recorte); recorte.connect(mojado); mojado.connect(salida);
    // camino original (apagado): el sonido pasa tal cual
    entrada.connect(seco); seco.connect(salida); seco.gain.value = 0;
    salida.connect(medidor); medidor.connect(destino);

    const buf = new Float32Array(medidor.fftSize);
    const suave = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.05);   // sin clics al cambiar

    return {
      aplicar(a) {
        const r = VP.calcular(a);
        const activo = a.activo !== false;
        suave(corte.frequency, r.corte);
        bandas.forEach((b, i) => suave(b.gain, r.bandas[i]));
        suave(refuerzo.gain, dbALin(r.refuerzo));
        const umbral = r.techoSalida - 1;               // el limitador deja el sonido 1 dB bajo el techo
        lim.threshold.value = umbral;
        sinMaqLim.gain.value = dbALin(-maquillajeLim(umbral));
        recorte.curve = curvaRecorte(dbALin(r.techoSalida));
        suave(mojado.gain, activo ? 1 : 0);             // encendido/apagado sin cortes
        suave(seco.gain, activo ? 0 : 1);
        return r;
      },
      medir() {
        medidor.getFloatTimeDomainData(buf);
        let pico = 0; for (let i = 0; i < buf.length; i++) pico = Math.max(pico, Math.abs(buf[i]));
        return { picoDb: pico > 0 ? 20 * Math.log10(pico) : -99, compresion: comp.reduction + lim.reduction };
      },
      desconectar() { try { entrada.disconnect(); medidor.disconnect(); } catch (e) {} },
    };
  }

  global.VPsonido = { crearCadena, curvaRecorte, dbALin };
})(typeof self !== 'undefined' ? self : this);
