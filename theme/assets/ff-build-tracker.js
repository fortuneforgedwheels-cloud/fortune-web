(function () {
  var root = document.querySelector('[data-ff-track]');
  if (!root) return;

  var form = root.querySelector('[data-ff-track-form]');
  if (form) {
    form.addEventListener('submit', function () {
      var button = form.querySelector('[type="submit"]');
      if (button) {
        button.disabled = true;
        button.textContent = 'Tracking…';
      }
    });
  }

  var dataEl = document.getElementById('ff-build-payload');
  var timelineUrl = root.getAttribute('data-timeline-url');
  if (!dataEl || !timelineUrl) return;

  var build;
  try {
    build = JSON.parse(dataEl.textContent);
  } catch (err) {
    return;
  }
  if (!build) return;

  fetch(timelineUrl)
    .then(function (response) {
      return response.json();
    })
    .then(function (timeline) {
      if (!timeline) return;
      var state = computeState(build, timeline);
      render(root, build, timeline, state);
      bindAccordion(root);
      if (window.history && window.history.replaceState && build.orderNumber) {
        var clean = new URL(window.location.href);
        clean.searchParams.delete('email');
        clean.searchParams.set('order', build.orderNumber);
        window.history.replaceState({}, '', clean.toString());
      }
    })
    .catch(function () {});

  function computeState(buildData, timelineData) {
    var steps = flattenSteps(timelineData);
    var totalDays = Number(timelineData.totalDays) || 56;
    var started = parseDate(buildData.startedAt);
    var now = new Date();
    var elapsedMs = Math.max(0, now.getTime() - started.getTime());
    var elapsedDays = elapsedMs / 86400000;
    var fulfilled = String(buildData.fulfillmentStatus || '').toUpperCase() === 'FULFILLED';
    var complete = fulfilled || elapsedDays >= totalDays;
    var progressDays = complete ? totalDays : Math.min(elapsedDays, totalDays - 0.01);
    var percent = complete ? 100 : Math.max(1, Math.min(99, Math.round((progressDays / totalDays) * 100)));

    var dayCursor = 0;
    var currentIndex = 0;
    for (var i = 0; i < steps.length; i += 1) {
      var nextCursor = dayCursor + steps[i].durationDays;
      if (progressDays < nextCursor || i === steps.length - 1) {
        currentIndex = i;
        break;
      }
      dayCursor = nextCursor;
    }
    if (complete) currentIndex = steps.length - 1;

    var current = steps[currentIndex];
    var next = steps[currentIndex + 1] || null;
    var phases = timelineData.phases.map(function (phase, phaseIndex) {
      var phaseSteps = steps.filter(function (step) {
        return step.phaseIndex === phaseIndex;
      });
      var first = phaseSteps[0];
      var last = phaseSteps[phaseSteps.length - 1];
      var status = 'upcoming';
      if (complete || current.phaseIndex > phaseIndex) status = 'complete';
      else if (current.phaseIndex === phaseIndex) status = 'current';
      return {
        phase: phase,
        index: phaseIndex,
        status: status,
        steps: phaseSteps.map(function (step) {
          var stepStatus = 'upcoming';
          if (complete || step.index < currentIndex) stepStatus = 'complete';
          else if (step.index === currentIndex) stepStatus = 'current';
          return Object.assign({}, step, { status: stepStatus });
        }),
        first: first,
        last: last
      };
    });

    return {
      steps: steps,
      currentIndex: currentIndex,
      current: current,
      next: next,
      phases: phases,
      percent: percent,
      complete: complete,
      startedLabel: formatDate(started),
      phaseNumber: current.phaseIndex + 1,
      phaseCount: timelineData.phases.length,
      stepNumber: currentIndex + 1,
      stepCount: steps.length
    };
  }

  function flattenSteps(timelineData) {
    var steps = [];
    var totalDays = Number(timelineData.totalDays) || 56;
    var counted = 0;
    timelineData.phases.forEach(function (phase) {
      counted += phase.steps.length;
    });
    timelineData.phases.forEach(function (phase, phaseIndex) {
      var phaseDays = Number(phase.days) || 1;
      var each = phaseDays / phase.steps.length;
      phase.steps.forEach(function (step) {
        steps.push({
          index: steps.length,
          phaseIndex: phaseIndex,
          phaseTitle: phase.title,
          title: step.title,
          detail: step.detail,
          durationDays: each
        });
      });
    });
    if (!steps.length) {
      steps.push({
        index: 0,
        phaseIndex: 0,
        phaseTitle: 'PRODUCTION',
        title: 'In Production',
        detail: 'Your set is moving through the standard build timeline.',
        durationDays: totalDays
      });
    }
    return steps;
  }

  function render(scope, buildData, timelineData, computed) {
    setText(scope, '[data-ff-order-badge]', 'ORDER ' + buildData.orderNumber);
    setText(scope, '[data-ff-status-badge]', computed.complete ? 'COMPLETE' : 'ON TRACK');
    setText(scope, '[data-ff-hello]', buildData.firstName ? 'Hi ' + buildData.firstName + ',' : 'Hi,');
    setText(
      scope,
      '[data-ff-phase-title]',
      computed.complete ? 'DELIVERED' : computed.current.phaseTitle
    );
    setText(
      scope,
      '[data-ff-phase-summary]',
      computed.complete
        ? 'Your set has completed the standard build timeline.'
        : phaseSummary(timelineData, computed.current.phaseIndex)
    );
    setText(scope, '[data-ff-started]', computed.startedLabel);
    setText(scope, '[data-ff-lead]', timelineData.orderToDoorLabel);
    setText(
      scope,
      '[data-ff-phase-count]',
      'PHASE ' + computed.phaseNumber + ' OF ' + computed.phaseCount
    );
    setText(scope, '[data-ff-percent]', computed.percent + '% COMPLETE');
    setText(
      scope,
      '[data-ff-now-kicker]',
      'HAPPENING NOW · STEP ' + computed.stepNumber + ' OF ' + computed.stepCount
    );
    setText(scope, '[data-ff-now-title]', computed.complete ? 'Delivered' : computed.current.title);
    setText(
      scope,
      '[data-ff-now-detail]',
      computed.complete
        ? 'This estimated tracker has reached the end of the standard order-to-door window.'
        : computed.current.detail
    );
    setText(scope, '[data-ff-now-state]', computed.complete ? 'COMPLETE' : 'IN PROGRESS');

    var nextWrap = scope.querySelector('[data-ff-next]');
    if (nextWrap) {
      if (!computed.complete && computed.next) {
        nextWrap.hidden = false;
        setText(scope, '[data-ff-next-title]', computed.next.title);
        setText(scope, '[data-ff-next-detail]', computed.next.detail);
      } else {
        nextWrap.hidden = true;
      }
    }

    setText(
      scope,
      '[data-ff-journey-sub]',
      computed.stepCount + ' steps · about ' + timelineData.orderToDoorLabel + ' order to door'
    );

    renderPhases(scope, computed);
    renderAccordion(scope, computed);
    renderSpecs(scope, buildData, computed);
  }

  function renderPhases(scope, computed) {
    var list = scope.querySelector('[data-ff-phasebar]');
    if (!list) return;
    list.innerHTML = computed.phases
      .map(function (item) {
        var cls = 'ff-track__phase';
        if (item.status === 'complete') cls += ' is-complete';
        if (item.status === 'current') cls += ' is-current';
        var node = item.status === 'complete' ? '✓' : String(item.index + 1);
        return (
          '<li class="' +
          cls +
          '"><span class="ff-track__phase-node">' +
          node +
          '</span><span class="ff-track__phase-label">' +
          escapeHtml(item.phase.short) +
          '</span></li>'
        );
      })
      .join('');
  }

  function renderAccordion(scope, computed) {
    var mount = scope.querySelector('[data-ff-accordion]');
    if (!mount) return;
    mount.innerHTML = computed.phases
      .map(function (item) {
        var open = item.status === 'current' || (computed.complete && item.index === computed.phases.length - 1);
        var cls = 'ff-track__phase-block';
        if (item.status === 'complete') cls += ' is-complete';
        if (item.status === 'current') cls += ' is-current';
        if (open) cls += ' is-open';
        var timeLabel =
          item.status === 'complete'
            ? 'Complete · ' + item.phase.days + ' days'
            : item.status === 'current'
              ? 'In progress · ' + item.phase.days + ' days'
              : 'Upcoming · ' + item.phase.days + ' days';
        var node = item.status === 'complete' ? '✓' : String(item.index + 1);
        var steps = item.steps
          .map(function (step) {
            var stepCls = 'ff-track__step';
            if (step.status === 'complete') stepCls += ' is-complete';
            if (step.status === 'current') stepCls += ' is-current';
            var stepState =
              step.status === 'complete' ? 'COMPLETE' : step.status === 'current' ? 'IN PROGRESS' : 'UPCOMING';
            return (
              '<li class="' +
              stepCls +
              '"><div class="ff-track__step-row"><span class="ff-track__step-title">' +
              escapeHtml(step.title) +
              '</span><span class="ff-track__step-state">' +
              stepState +
              '</span></div><p class="ff-track__step-detail">' +
              escapeHtml(step.detail) +
              '</p></li>'
            );
          })
          .join('');
        return (
          '<div class="' +
          cls +
          '"><button class="ff-track__phase-toggle" type="button" aria-expanded="' +
          (open ? 'true' : 'false') +
          '"><span class="ff-track__phase-index">' +
          node +
          '</span><span><span class="ff-track__phase-name">' +
          escapeHtml(item.phase.title) +
          '</span><span class="ff-track__phase-copy">' +
          escapeHtml(item.phase.summary) +
          '</span><span class="ff-track__phase-time">' +
          timeLabel +
          '</span></span><span class="ff-track__chevron" aria-hidden="true">' +
          (open ? '▴' : '▾') +
          '</span></button><ol class="ff-track__steps">' +
          steps +
          '</ol></div>'
        );
      })
      .join('');
  }

  function renderSpecs(scope, buildData, computed) {
    var mount = scope.querySelector('[data-ff-specs]');
    if (!mount) return;
    var fitment = buildData.fitment || '';
    var rows = [
      ['Design', buildData.design || buildData.productTitle],
      ['Series', buildData.series],
      ['Fitment', fitment],
      ['Front', fitment && buildData.frontSpec && fitment.indexOf(buildData.frontSpec) !== -1 ? '' : buildData.frontSpec],
      ['Rear', fitment && buildData.rearSpec && fitment.indexOf(buildData.rearSpec) !== -1 ? '' : buildData.rearSpec],
      ['Finish', buildData.finish],
      ['Vehicle', buildData.vehicle],
      ['Order', buildData.orderNumber],
      ['Invoice', buildData.invoiceNumber || buildData.orderNumber],
      ['Production started', computed.startedLabel]
    ].filter(function (row) {
      return row[1];
    });
    mount.innerHTML = rows
      .map(function (row) {
        return (
          '<div class="ff-track__spec-row"><dt>' +
          escapeHtml(row[0]) +
          '</dt><dd>' +
          escapeHtml(row[1]) +
          '</dd></div>'
        );
      })
      .join('');
  }

  function bindAccordion(scope) {
    scope.addEventListener('click', function (event) {
      var button = event.target.closest('.ff-track__phase-toggle');
      if (!button || !scope.contains(button)) return;
      var block = button.parentElement;
      var open = !block.classList.contains('is-open');
      block.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
      var chevron = button.querySelector('.ff-track__chevron');
      if (chevron) chevron.textContent = open ? '▴' : '▾';
    });
  }

  function phaseSummary(timelineData, index) {
    return (timelineData.phases[index] && timelineData.phases[index].summary) || '';
  }

  function parseDate(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return new Date();
    return date;
  }

  function formatDate(date) {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function setText(scope, selector, value) {
    var el = scope.querySelector(selector);
    if (el) el.textContent = value || '';
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
})();
