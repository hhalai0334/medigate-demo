/* @ds-bundle: {"format":4,"namespace":"MediGate","components":[{"name":"Button"},{"name":"TextField"},{"name":"StatusChip"},{"name":"Card"}]} */
(function () {
  var React = window.React;
  var h = React.createElement;
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }
  function omit(obj, keys) { var o = {}; for (var k in obj) if (keys.indexOf(k) < 0) o[k] = obj[k]; return o; }

  function Button(props) {
    var variant = props.variant || 'secondary';
    var size = props.size || 'md';
    var rest = omit(props, ['variant', 'size', 'className', 'children', 'type']);
    rest.type = props.type || 'button';
    rest.className = cx('mg-btn', 'mg-btn-' + variant, size === 'sm' && 'mg-btn-sm', props.className);
    return h('button', rest, props.children);
  }

  var fieldSeq = 0;
  function TextField(props) {
    var idRef = React.useRef(null);
    if (!idRef.current) idRef.current = props.id || 'mg-field-' + (++fieldSeq);
    var id = idRef.current;
    var hintId = id + '-hint';
    var rest = omit(props, ['label', 'hint', 'error', 'className', 'id']);
    rest.id = id;
    rest.className = 'mg-input';
    if (props.error) rest['aria-invalid'] = 'true';
    if (props.hint || props.error) rest['aria-describedby'] = hintId;
    return h('div', { className: cx('mg-field', props.error && 'mg-field-error', props.className) },
      h('label', { className: 'mg-label', htmlFor: id }, props.label),
      h('input', rest),
      (props.error || props.hint) ? h('div', { id: hintId, className: 'mg-hint' }, props.error || props.hint) : null
    );
  }

  var STATUS_TEXT = { available: 'Available', full: 'Full', reserved: 'Reserved', neutral: 'Closed' };
  function StatusChip(props) {
    var status = props.status || 'neutral';
    return h('span', { className: cx('mg-chip', 'mg-chip-' + status, props.className) },
      h('span', { className: 'mg-chip-dot', 'aria-hidden': 'true' }),
      props.children != null ? props.children : STATUS_TEXT[status]
    );
  }

  function Card(props) {
    var rest = omit(props, ['title', 'meta', 'action', 'className', 'children']);
    rest.className = cx('mg-card', props.className);
    return h('section', rest,
      (props.title || props.action) ? h('header', { className: 'mg-card-head' },
        h('div', null,
          props.title ? h('h3', { className: 'mg-card-title' }, props.title) : null,
          props.meta ? h('div', { className: 'mg-card-meta' }, props.meta) : null
        ),
        props.action || null
      ) : null,
      props.children
    );
  }

  window.MediGate = window.MediGate || {};
  window.MediGate.Button = Button;
  window.MediGate.TextField = TextField;
  window.MediGate.StatusChip = StatusChip;
  window.MediGate.Card = Card;
})();
