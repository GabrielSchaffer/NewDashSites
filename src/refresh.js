export function createRefreshService({ queryNames, sqlByName, runQuery, saveSnapshot }) {
  let inProgress = false;
  let progress = null;

  async function runRefresh() {
    const consultas = {};
    const resumo = [];
    progress = { concluidas: [], atual: null };

    for (const name of queryNames) {
      progress.atual = name;
      let outcome;
      try {
        outcome = await runQuery(name, sqlByName[name]);
      } catch (error) {
        progress.atual = null;
        const wrapped = new Error(error.message);
        wrapped.code = 'QUERY_FAILED';
        wrapped.queryName = name;
        throw wrapped;
      }
      progress.concluidas.push(name);
      progress.atual = null;
      consultas[name] = outcome;
      resumo.push({
        nome: name,
        linhas: outcome.dados.length,
        bytes_processados: outcome.bytes_processados,
        duracao_ms: outcome.duracao_ms,
        job_id: outcome.job_id,
      });
    }

    const atualizadoEm = new Date().toISOString();
    await saveSnapshot({
      atualizado_em: atualizadoEm,
      consultas,
    });

    return {
      atualizado_em: atualizadoEm,
      consultas: resumo,
    };
  }

  return {
    isRunning() {
      return inProgress;
    },

    start() {
      if (inProgress) {
        const error = new Error('em andamento');
        error.code = 'IN_PROGRESS';
        return Promise.reject(error);
      }

      inProgress = true;
      return runRefresh().finally(() => {
        inProgress = false;
        progress = null;
      });
    },

    progress() {
      if (!progress) return null;
      return {
        consultas: queryNames,
        concluidas: [...progress.concluidas],
        atual: progress.atual,
      };
    },
  };
}
