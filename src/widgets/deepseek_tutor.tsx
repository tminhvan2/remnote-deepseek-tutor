import React from 'react';
import ReactDOM from 'react-dom';
import { renderWidget, usePlugin } from '@remnote/plugin-sdk';
import { Tutor } from '../tutor/Tutor';
import { previewBridge, remnoteBridge } from '../tutor/bridge';

function ConnectedTutor() {
  const plugin = usePlugin();
  const bridge = React.useMemo(() => remnoteBridge(plugin), [plugin]);
  return <Tutor bridge={bridge} />;
}
if (new URLSearchParams(window.location.search).get('preview') === '1') {
  const root = document.createElement('div');
  document.body.appendChild(root);
  ReactDOM.render(<Tutor bridge={previewBridge()} />, root);
} else renderWidget(ConnectedTutor);
