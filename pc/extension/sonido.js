// Volumen+ PC — cadena de sonido (Web Audio). La usan la página de audio de la extensión y la app de escritorio.
// 1.1 — motor profesional (AudioWorklet, limitador-worklet.js):
//   filtro de sub-bajo → ecualizador turbo de 10 bandas → normalizador de sonoridad (LUFS)
//   → compresor multibanda suave (3 bandas) → limitador de pico real (true-peak, 4x) → salida
//   La salida nunca pasa de -1 dBTP (-2 con Dolby): sube sin distorsionar, sin "bombear" ni callarse.
// Si el navegador no puede cargar el motor, queda la cadena 1.0 (compresor + limitador + recorte suave).
'use strict';
(function (global) {
  const dbALin = db => Math.pow(10, db / 20);

  // ---- motor profesional ----
  // url: ruta del módulo (extensión). Sin url se carga desde el código ya leído (app de escritorio).
  async function prepararMotor(ctx, url) {
    if (ctx.__vpMotor !== undefined) return ctx.__vpMotor;
    try {
      if (!ctx.audioWorklet) throw new Error('Este navegador no tiene AudioWorklet');
      if (url) await ctx.audioWorklet.addModule(url);
      else {
        // App de escritorio (file://): Chrome no deja cargar módulos blob: desde un archivo; data: sí.
        if (!global.VP_MOTOR_FUENTE) throw new Error('Falta limitador-worklet.js');
        try {
          await ctx.audioWorklet.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(global.VP_MOTOR_FUENTE));
        } catch (e) {
          await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([global.VP_MOTOR_FUENTE], { type: 'text/javascript' })));
        }
      }
      ctx.__vpMotor = true;
    } catch (e) {
      ctx.__vpMotor = false;
      ctx.__vpMotorError = String(e && e.message || e);
    }
    return ctx.__vpMotor;
  }

  // ---- cadena 1.0 (respaldo) ----
  // El compresor de Chrome sube el volumen por su cuenta («maquillaje»). Se mide y se descuenta.
  const MAQUILLAJE_COMP = 4.99;                    // dB, con umbral -20, rodilla 12, relación 2.5
  const maquillajeLim = umbral => -0.57 * umbral;  // dB, relación 20 y rodilla 0 (medido en Chrome)
  const cfgMotor = r => ({ sonoridad: r.sonoridad, techo: r.techoSalida, comp: true });

  function curvaRecorte(techoLin) {
    const n = 4096, c = new Float32Array(n), rodilla = 0.9 * techoLin;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1, ax = Math.abs(x);
      const y = ax <= rodilla ? ax : rodilla + (techoLin - rodilla) * Math.tanh((ax - rodilla) / (techoLin - rodilla));
      c[i] = Math.sign(x) * Math.min(y, techoLin);
    }
    return c;
  }

  // a (opcional): ajustes iniciales, para que el motor arranque ya con el techo y la sonoridad correctos.
  function crearCadena(ctx, entrada, destino, a) {
    const pro = ctx.__vpMotor === true;
    const corte = ctx.createBiquadFilter(); corte.type = 'highpass'; corte.Q.value = 0.707;
    const bandas = VP.CENTROS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking';
      b.frequency.value = i === 0 ? 45 : i === 9 ? 12000 : f;
      b.Q.value = 1.1;
      return b;
    });
    const mojado = ctx.createGain(), seco = ctx.createGain(), salida = ctx.createGain();
    const medidor = ctx.createAnalyser(); medidor.fftSize = 2048;

    entrada.connect(corte);
    let previo = corte;
    for (const b of bandas) { previo.connect(b); previo = b; }

    let turbo = null, ultima = null;                  // motor profesional
    let refuerzo, comp, lim, sinMaqLim, recorte;      // cadena 1.0
    if (pro) {
      turbo = new AudioWorkletNode(ctx, 'vp-turbo', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
        channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers',
        processorOptions: a ? { cfg: cfgMotor(VP.calcular(a)) } : {},
      });
      turbo.port.onmessage = e => { ultima = e.data; };
      previo.connect(turbo); turbo.connect(mojado);
    } else {
      refuerzo = ctx.createGain();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 2.5; comp.attack.value = 0.012; comp.release.value = 0.25;
      const sinMaqComp = ctx.createGain(); sinMaqComp.gain.value = dbALin(-MAQUILLAJE_COMP);
      lim = ctx.createDynamicsCompressor();
      lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
      sinMaqLim = ctx.createGain();
      recorte = ctx.createWaveShaper(); recorte.oversample = '4x';
      previo.connect(refuerzo); refuerzo.connect(comp); comp.connect(sinMaqComp); sinMaqComp.connect(lim);
      lim.connect(sinMaqLim); sinMaqLim.connect(recorte); recorte.connect(mojado);
    }
    mojado.connect(salida);
    // camino original (apagado): el sonido pasa tal cual
    entrada.connect(seco); seco.connect(salida); seco.gain.value = 0;
    salida.connect(medidor); medidor.connect(destino);

    const buf = new Float32Array(medidor.fftSize);
    const suave = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.05);   // sin clics al cambiar

    return {
      motor: pro ? 'profesional' : 'básico',
      aplicar(a) {
        const r = VP.calcular(a);
        const activo = a.activo !== false;
        suave(corte.frequency, r.corte);
        bandas.forEach((b, i) => suave(b.gain, r.bandas[i]));
        if (pro) {
          turbo.port.postMessage({ cfg: cfgMotor(r) });
        } else {
          suave(refuerzo.gain, dbALin(r.refuerzo));
          const umbral = r.techoSalida - 1;
          lim.threshold.value = umbral;
          sinMaqLim.gain.value = dbALin(-maquillajeLim(umbral));
          recorte.curve = curvaRecorte(dbALin(r.techoSalida));
        }
        suave(mojado.gain, activo ? 1 : 0);             // encendido/apagado sin cortes
        suave(seco.gain, activo ? 0 : 1);
        return r;
      },
      medir() {
        if (pro && ultima) {
          return {
            picoDb: ultima.picoDb, compresion: ultima.limDb + Math.min(0, ...ultima.compDb),
            lufs: ultima.lufsSalida, lufsEntrada: ultima.lufsEntrada, normDb: ultima.normDb, motor: 'profesional',
          };
        }
        medidor.getFloatTimeDomainData(buf);
        let pico = 0; for (let i = 0; i < buf.length; i++) pico = Math.max(pico, Math.abs(buf[i]));
        return { picoDb: pico > 0 ? 20 * Math.log10(pico) : -99, compresion: comp ? comp.reduction + lim.reduction : 0, motor: pro ? 'profesional' : 'básico' };
      },
      desconectar() { try { entrada.disconnect(); medidor.disconnect(); if (turbo) turbo.port.onmessage = null; } catch (e) {} },
    };
  }

  global.VPsonido = { crearCadena, prepararMotor, curvaRecorte, dbALin };
})(typeof self !== 'undefined' ? self : this);
