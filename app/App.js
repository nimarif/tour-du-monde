import { useEffect, useRef } from 'react';
import { BackHandler, Share } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import gameHtml from './html';

const BG = '#07041a';

// Bouton retour Android : ferme le panneau ouvert, sinon revient au menu.
const BACK_JS = `(function(){
  var g=function(id){return document.getElementById(id)};
  var v=g('var'); if(v&&!v.hidden){g('v-x').click();return;}
  var s=g('sheet'); if(s&&!s.hidden){s.hidden=true;return;}
  if(g('game')&&!g('game').hidden){g('quit').click();return;}
  if(g('end')&&!g('end').hidden){g('menu').click();return;}
  if(g('mend')&&!g('mend').hidden){g('m-menu').click();return;}
})();true;`;

export default function App() {
  const web = useRef(null);
  const screen = useRef('home');
  const wantMic = useRef(false); // le joueur a activé le micro
  const hints = useRef([]);

  const toGame = (js) => web.current?.injectJavaScript(js + ';true;');

  const startListening = () => {
    ExpoSpeechRecognitionModule.start({
      lang: 'fr-FR',
      interimResults: true,
      continuous: true,
      maxAlternatives: 1,
      contextualStrings: hints.current, // noms des joueurs possibles : aide la reconnaissance
      androidIntentOptions: {
        EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 800,
      },
    });
  };

  // Résultats de la reconnaissance -> le jeu
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results?.[0]?.transcript || '';
    if (t) toGame(`window.__voice(${JSON.stringify(t)},${e.isFinal ? 'true' : 'false'})`);
  });
  // Android coupe parfois l'écoute : on relance tant que le micro est actif
  useSpeechRecognitionEvent('end', () => {
    if (wantMic.current) setTimeout(() => wantMic.current && startListening(), 150);
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (e.error === 'no-speech' || e.error === 'speech-timeout') return; // silence : on relance via 'end'
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') {
      wantMic.current = false;
    }
    toGame(`window.__voiceErr(${JSON.stringify(e.error)})`);
  });

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen.current === 'home') return false; // quitte l'app
      web.current?.injectJavaScript(BACK_JS);
      return true;
    });
    return () => sub.remove();
  }, []);

  const onMessage = async (e) => {
    const data = e.nativeEvent.data || '';
    if (data.startsWith('screen:')) {
      screen.current = data.slice(7);
    } else if (data.startsWith('share:')) {
      Share.share({ message: data.slice(6) }).catch(() => {});
    } else if (data.startsWith('mic:start')) {
      try { hints.current = JSON.parse(data.slice(10) || '[]'); } catch { hints.current = []; }
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) {
        toGame(`window.__voiceErr('not-allowed')`);
        return;
      }
      wantMic.current = true;
      startListening();
    } else if (data === 'mic:stop') {
      wantMic.current = false;
      ExpoSpeechRecognitionModule.stop();
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: BG }} edges={['top', 'bottom']}>
        <StatusBar style="light" />
        <WebView
          ref={web}
          source={{ html: gameHtml, baseUrl: 'https://tourdumonde.app/' }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          onMessage={onMessage}
          overScrollMode="never"
          setSupportMultipleWindows={false}
          style={{ flex: 1, backgroundColor: BG }}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
