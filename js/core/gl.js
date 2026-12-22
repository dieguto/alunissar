// PROTOTYPE - NOT FOR PRODUCTION
// Camada fina sobre o WebGL2: programas com #include, malhas, texturas e alvos de desenho. Não sabe
// nada do jogo. Erro de shader sai com a linha do código, porque o driver só diz o número.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl = {};

  /** Trechos de GLSL por nome; um shader puxa com `#include <nome>`. */
  G.chunks = {};

  // Cada textura compartilhada mora sempre na mesma unidade: ninguém religa o que é comum.
  G.UNITS = {
    uShadowNear: 0,
    uShadowFar: 1,
    uMacroH: 2,
    uMacroG: 3,
    uMacroS: 4,
    uDetailH: 5,
    uDetailG: 6,
    uDetailS: 7,
    uNoise: 8,
    uAtlas: 9,
    uTrackNear: 10,
    uTrackFar: 11,
  };
  const FREE = 12;    // daqui em diante cada programa usa como quiser
  const SCRATCH = 15; // criar textura mexe na unidade ativa: sempre nesta, para não desligar as compartilhadas

  /** Contexto WebGL2 com as extensões de ponto flutuante, ou null. */
  G.context = function (canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;
    gl.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    const a = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.anisotropy = a
      ? { key: a.TEXTURE_MAX_ANISOTROPY_EXT, max: Math.min(8, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) }
      : null;
    return gl;
  };

  // ---- programas ---------------------------------------------------------------------------------
  const HEAD = '#version 300 es\n'
    + ['float', 'int', 'sampler2D', 'sampler2DShadow'].map(type => `precision highp ${type};\n`).join('');

  function expand(src, seen = new Set()) {
    return src.replace(/^[ \t]*#include <([\w/-]+)>[ \t]*$/gm, (_, name) => {
      if (seen.has(name)) return '';
      if (!(name in G.chunks)) throw new Error('trecho GLSL inexistente: ' + name);
      seen.add(name);
      return expand(G.chunks[name], seen);
    });
  }

  // nome -> fontes · contexto -> programas já mandados para a placa
  const sources = new Map(), started = new WeakMap();

  /**
   * Registra um programa quando o arquivo carrega. `defines` vira #define no topo dos dois shaders.
   * @param {string} name @param {string} vs @param {string} fs @param {Object<string, boolean|number>} [defines]
   */
  G.source = function (name, vs, fs, defines = {}) { sources.set(name, { vs, fs, defines }); };

  /** Manda compilar e ligar, sem perguntar o resultado: perguntar faz o navegador esperar. */
  function start(gl, name) {
    if (!started.has(gl)) started.set(gl, new Map());
    const all = started.get(gl);
    if (all.has(name)) return all.get(name);
    const { vs, fs, defines } = sources.get(name);
    const flags = { ...(gl.hdr ? {} : { LDR: 1 }), ...defines };
    const top = HEAD
      + Object.entries(flags)
        .filter(([, v]) => v !== false)
        .map(([k, v]) => `#define ${k} ${v === true ? 1 : v}\n`)
        .join('');
    const prog = gl.createProgram();
    const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, text]) => {
      const s = gl.createShader(type), src = top + expand(text);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
      return { s, src };
    });
    gl.linkProgram(prog);
    const job = { prog, parts };
    all.set(name, job);
    return job;
  }

  /** Começa a compilar tudo o que foi registrado. O driver trabalha em paralelo enquanto o jogo faz outras contas. */
  G.warm = function (gl) {
    gl.parallel = gl.getExtension('KHR_parallel_shader_compile');
    for (const name of sources.keys()) start(gl, name);
    gl.flush();
  };
  /** Fração já compilada, de 0 a 1. Sem a extensão não dá para saber: responde 1 e a espera acontece no uso. */
  G.warmth = function (gl) {
    const jobs = [...started.get(gl).values()];
    return gl.parallel
      ? jobs.filter(j => j.done || gl.getProgramParameter(j.prog, gl.parallel.COMPLETION_STATUS_KHR)).length
      / jobs.length
      : 1;
  };

  /** Erro de um shader com o trecho do código em volta da linha que falhou. */
  function explain(gl, { s, src }, name) {
    if (gl.getShaderParameter(s, gl.COMPILE_STATUS)) return;
    const log = gl.getShaderInfoLog(s) || '', at = +((/ERROR: \d+:(\d+)/.exec(log) || [])[1] || 1);
    throw new Error(
      `shader ${name}: ${log}\n${src.split('\n')
        .map((l, i) => `${i + 1}: ${l}`)
        .slice(Math.max(0, at - 5), at + 3)
        .join('\n')}`
    );
  }

  /**
   * Programa registrado, pronto para usar.
   * @returns {object} prog · u: uniforms por nome · unit: unidade de cada textura · use(): liga o programa
   */
  G.program = function (gl, name) {
    const job = start(gl, name), { prog, parts } = job;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
      parts.forEach((p, i) => explain(gl, p, name + (i ? '.fs' : '.vs')));
      throw new Error(`link ${name}: ${gl.getProgramInfoLog(prog)}`);
    }
    if (!job.done) for (const p of parts) gl.deleteShader(p.s);
    job.done = true;
    const u = {};
    const unit = {};
    const samplers = new Set([
      gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW,
    ]);
    let next = FREE;
    gl.useProgram(prog);
    for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      const key = info.name.replace(/\[0\]$/, '');
      const loc = gl.getUniformLocation(prog, key);
      if (!loc) continue; // pertence a um bloco
      u[key] = loc;
      if (samplers.has(info.type)) {
        unit[key] = key in G.UNITS ? G.UNITS[key] : next++;
        gl.uniform1i(loc, unit[key]);
      }
    }
    const block = gl.getUniformBlockIndex(prog, 'Frame');
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(prog, block, 0);
    return { prog, name, u, unit, use() { gl.useProgram(prog); } };
  };

  /** Bloco de uniforms compartilhado por todos os programas, na ligação 0. @param {number} floats tamanho */
  G.block = function (gl, floats) {
    const buffer = gl.createBuffer(), data = new Float32Array(floats);
    gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer);
    return {
      data,
      upload() {
        gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
        gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data);
      },
    };
  };

  // ---- malhas ------------------------------------------------------------------------------------
  /** Malha de modelo vinda de MeshBuilder.build(). */
  G.model = function (gl, built) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.STATIC_DRAW);
    // quantos números, de que tipo, normalizado, a partir de que byte
    const F = gl.FLOAT, B = gl.UNSIGNED_BYTE;
    const layout = [
      [3, F, false, 0],
      [3, F, false, 12],
      [2, F, false, 24],
      [4, B, true, 32],
      [4, B, true, 36],
      [4, B, false, 40],
    ];
    layout.forEach(([n, type, norm, off], loc) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, type, norm, 44, off);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, built.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const type = built.index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    const count = built.index.length;
    return {
      vao,
      count,
      draw() {
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, count, type, 0);
      },
    };
  };

  /**
   * Malha simples de floats intercalados, com instâncias opcionais.
   * @param {WebGL2RenderingContext} gl
   * @param {object} o verts · layout: floats de cada atributo · index · mode · instances {layout, max}
   */
  G.mesh = function (gl, { verts, layout, index = null, mode = gl.TRIANGLES, instances = null }) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    let loc = 0;
    const attributes = (list, divisor) => {
      const stride = list.reduce((a, b) => a + b, 0) * 4;
      let off = 0;
      for (const n of list) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off);
        if (divisor) gl.vertexAttribDivisor(loc, 1);
        off += n * 4;
        loc++;
      }
      return stride;
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const stride = attributes(layout, 0), vertices = verts.byteLength / stride;
    let ibo = null, istride = 0;
    if (instances) {
      ibo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
      istride = attributes(instances.layout, 1);
      gl.bufferData(gl.ARRAY_BUFFER, instances.max * istride, gl.DYNAMIC_DRAW);
    }
    if (index) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    const type = index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    return {
      vao,
      /** Troca os dados das instâncias a partir da instância `first`. */
      update(data, first = 0, length = data.length) {
        gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
        gl.bufferSubData(gl.ARRAY_BUFFER, first * istride, data, 0, length);
      },
      draw(n = 1, count = index ? index.length : vertices, first = 0) {
        gl.bindVertexArray(vao);
        if (instances) {
          if (index) {
            gl.drawElementsInstanced(mode, count, type, first, n);
          } else {
            gl.drawArraysInstanced(mode, first, count, n);
          }
        } else if (index) {
          gl.drawElements(mode, count, type, first);
        } else {
          gl.drawArrays(mode, first, count);
        }
      },
    };
  };

  /** Triângulo que cobre a tela, sem buffer: o vertex shader usa gl_VertexID. */
  G.fullscreen = function (gl) {
    const vao = gl.createVertexArray();
    return {
      draw() {
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  };

  // ---- texturas e alvos ----------------------------------------------------------------------------
  /** Formato interno, canais e tipo do dado, pelos nomes que o WebGL usa. */
  const FORMATS = {
    R32F: ['R32F', 'RED', 'FLOAT'],
    RG16F: ['RG16F', 'RG', 'FLOAT'],
    RGBA16F: ['RGBA16F', 'RGBA', 'FLOAT'],
    RGBA8: ['RGBA8', 'RGBA', 'UNSIGNED_BYTE'],
    SRGB: ['SRGB8_ALPHA8', 'RGBA', 'UNSIGNED_BYTE'],
  };

  /**
   * Textura 2D.
   * @param {WebGL2RenderingContext} gl
   * @param {object} o format: ver FORMATS · w, h · source: dado bruto, canvas ou null · filter: 'nearest' ou 'linear'
   *   · mips: uma lista traz os níveis prontos, true pede para a placa gerar · wrap: 'repeat' ou 'clamp' · aniso
   */
  G.texture = function (gl, {
    format, w, h, source = null, filter = 'linear', mips = false, wrap = 'clamp', aniso = false,
  }) {
    const [internal, layout, type] = FORMATS[format].map(key => gl[key]);
    const tex = gl.createTexture(), raw = source === null || ArrayBuffer.isView(source);
    G.bind(gl, SCRATCH, tex);
    if (raw) {
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, layout, type, source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, layout, type, source);
    }
    if (Array.isArray(mips)) {
      mips.forEach((m, i) => gl.texImage2D(gl.TEXTURE_2D, i + 1, internal, m.w, m.h, 0, layout, type, m.data));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, mips.length);
    } else if (mips) {
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    const sharp = filter === 'nearest' ? gl.NEAREST : gl.LINEAR;
    const across = filter === 'nearest' ? gl.NEAREST_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR;
    const edge = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? across : sharp);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, sharp);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
    if (aniso && gl.anisotropy) gl.texParameterf(gl.TEXTURE_2D, gl.anisotropy.key, gl.anisotropy.max);
    return tex;
  };

  G.bind = function (gl, unit, tex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  };

  /** Alvo de desenho com uma textura de cor. Com `mips`, chame mipmap() depois de desenhar nele. */
  G.target = function (gl, w, h, {
    format = gl.hdr ? 'RGBA16F' : 'RGBA8', wrap = 'clamp', mips = false, aniso = false,
  } = {}) {
    const tex = G.texture(gl, { format, w, h, wrap, mips, aniso }), fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return {
      tex,
      fbo,
      w,
      h,
      use() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, w, h);
      },
      mipmap() {
        G.bind(gl, SCRATCH, tex);
        gl.generateMipmap(gl.TEXTURE_2D);
      },
      free() {
        gl.deleteTexture(tex);
        gl.deleteFramebuffer(fbo);
      },
    };
  };

  /** Alvo da cena: cor e profundidade com várias amostras por pixel, resolvido em `out`. */
  G.scene = function (gl, w, h, want) {
    const fmt = gl.hdr ? gl.RGBA16F : gl.RGBA8;
    const max = Math.max(0, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) || [0]));
    const samples = Math.min(want, max);
    const out = G.target(gl, w, h);
    const fbo = gl.createFramebuffer();
    const color = gl.createRenderbuffer();
    const depth = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    for (const [rb, format, point] of [
      [color, fmt, gl.COLOR_ATTACHMENT0],
      [depth, gl.DEPTH_COMPONENT32F, gl.DEPTH_ATTACHMENT],
    ]) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, rb);
    }
    return {
      w,
      h,
      out,
      samples,
      use() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, w, h);
      },
      resolve() {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out.fbo);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      },
      free() {
        gl.deleteFramebuffer(fbo);
        gl.deleteRenderbuffer(color);
        gl.deleteRenderbuffer(depth);
        out.free();
      },
    };
  };

  /** Mapa de sombra com comparação feita pela placa. */
  G.shadow = function (gl, size) {
    const tex = gl.createTexture(), fbo = gl.createFramebuffer();
    G.bind(gl, SCRATCH, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ]) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    return {
      tex,
      size,
      use() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, size, size);
      },
    };
  };
})();
