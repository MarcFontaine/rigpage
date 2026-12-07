import * as State from '../state.svelte';
import {type CmdType} from '../state.svelte';
import {webRTCClient} from '../state.svelte';
import GstWebRTCAPI from 'gstwebrtc-api';
import type {Peer} from 'gstwebrtc-api/types/gstwebrtc-api.js';
import ConsumerSession from 'gstwebrtc-api/types/consumer-session.js';
import {type GstWebRTCConfig} from 'gstwebrtc-api/types/config.js';
import { ConfigVar } from '../config/ConfigVar.svelte';
import { CMD, toCBOR } from '../rig_to_usb/cmd';
import {setGuiMode, GuiMode} from '../gui';
import {processHIDbytes} from '../rig_to_usb/hidraw';

export const metaName = new ConfigVar(
    { default: 'XK852RigControl-1234567'
    , path: [ 'webrtc', 'meta', 'name' ]
    });

export const metaProducerName = new ConfigVar(
    { default: 'XK852-Halle-ingres'
    , path: [ 'webrtc', 'meta', 'producerName' ]
    });

export const reconnectionTimeout = new ConfigVar(
    { default: 30
    , path: [ 'webrtc', 'reconnectionTimeout' ]
    });

export const signalingServer = new ConfigVar(
    { default: 'wss://bla.blub.com:443/ice'
    , path: [ 'webrtc', 'signalingServer' ]
    });

export const IceServerUrls = new ConfigVar(
    { default: 'turn:ice.server.org:3478'
    , path: [ 'webrtc', 'IceServer','urls' ]
    });

export const IceServerUsername = new ConfigVar(
    { default: 'MyUserName'
    , path: [ 'webrtc', 'IceServer', 'username' ]
    });

//export const IceServerCredential = new PasswordConfig(
export const IceServerCredential = new ConfigVar(
    { default: 'MySecret'
    , path: [ 'webrtc', 'IceServer', 'credential' ]
    });

export const enableSink = new ConfigVar(
    { default: false
    , path: [ 'webrtc', 'sink', 'enable' ]
    });

export const enableSource = new ConfigVar(
    { default: false
    , path: [ 'webrtc', 'source', 'enable' ]
    });

function getConfig() : GstWebRTCConfig
{
return {
    "meta": {
       "name": metaName.value,
       "producerName": metaProducerName.value
     },
     "reconnectionTimeout": reconnectionTimeout.value,
     "signalingServerUrl": signalingServer.value,
     "webrtcConfig": {
        "iceServers": [
           {
              "urls": IceServerUrls.value,
              "username": IceServerUsername.value,
              "credential": IceServerCredential.value
            }
          ]
       }
  }
}

export function initRemoteStreams(api: GstWebRTCAPI) {
  const listener = {
    producerAdded: producerAdded,
    producerRemoved: producerRemoved
  };

  api.registerPeerListener(listener);
  for (const producer of api.getAvailableProducers()) {
    listener.producerAdded(producer);
  }
}

function producerRemoved(producer: Peer) {
  const id = producer.id;
  if (webRTCClient.producers[id]) {
    if (webRTCClient.producers[id].session) {
      webRTCClient.producers[id].session.close();
    };
    delete webRTCClient.producers[id]
  }
};

function producerAdded(producer: Peer) {
  const producerId = producer.id
  webRTCClient.producers[producerId] = {
    producer: producer
    , hasSession: false
    , session: null
    , streaming: false
    , hasRemoteControl: false
    };
};

export function startSession(
    state : State.ProducerState,
    videoElement: HTMLVideoElement,
    session: ConsumerSession) {
  state.session = session;

  session.mungeStereoHack = true;

  session.addEventListener("error", (event: Event) => {
    const custom = event as CustomEvent;
    if (state.session === session) {
      console.error(custom.detail);
    }
  });

  session.addEventListener("closed", () => {
    if (state.session === session) {
      videoElement.pause();
      videoElement.srcObject = null;
      state.hasSession = false;
      state.streaming = false;
      state.hasRemoteControl = false;
      state.session = null;
    }
  });

  session.addEventListener("streamsChanged", () => {
    console.log("streamChanged");
    if (state.session === session) {
      const streams = session.streams;
      if (streams.length > 0) {
	videoElement.srcObject = streams[0];
	videoElement.play().catch(() => {});
      }
    }
    const peerConnection: RTCPeerConnection = session.rtcPeerConnection;
    if (peerConnection) {
      console.log("Native PeerConnection erfolgreich gegriffen.");
      peerConnection.ondatachannel = (dcEvent: RTCDataChannelEvent) => {
        handleIncomingDataChannel(dcEvent.channel);
      };
    }
  });

  session.addEventListener("remoteControllerChanged", () => {
    if (state.session === session) {
      const remoteController = session.remoteController;
      if (remoteController) {
	state.hasRemoteControl = true;
	remoteController.attachVideoElement(videoElement);
	remoteController.addEventListener("info", (event:Event) => {
          const custom = event as CustomEvent;
	  console.log("Received info message from producer: ", custom.detail);
	});
      } else {
	state.hasRemoteControl = false;
      }
    }
  });

  state.hasSession = true;
  session.connect();
};

export function initWebRTC() : GstWebRTCAPI {
  const api: GstWebRTCAPI = new GstWebRTCAPI(getConfig());
  return api;
};

function handleIncomingDataChannel(dataChannel: RTCDataChannel) {
  dataChannel.binaryType = "arraybuffer";
  dataChannel.addEventListener('open', () => {
    channel = dataChannel;
    console.log(`Data Channel open : ${dataChannel.label}`);
  });
  dataChannel.addEventListener('message', (messageEvent: MessageEvent) => {
    let bytes: Uint8Array;
    if (messageEvent.data instanceof ArrayBuffer) {
      bytes = new Uint8Array(messageEvent.data);
      if (State.webrtc_channel_enable.value) processHIDbytes(bytes);
    };
  });
  dataChannel.addEventListener('close', () => {
    channel = null;
    console.log(`Data Channel closed : ${dataChannel.label}`);
  });
}

var channel: null | RTCDataChannel = null;

export function cmdToWebRTC(data: Uint8Array): boolean {
  if (!channel || channel.readyState !== 'open') {
    console.warn('Cannot send binary: Channel is not open.');
    return false;
  }
  channel.send(data);
  return true;
}

export function initCmdChannel() {
  State.setSendCmdCallback(send_cat);
  setGuiMode(GuiMode.Connected);
}


function send_cat(cmd: CmdType) {
  const bytes = toCBOR(
    {
      cmd: CMD.SendCat,
      bytes: cmd.xk852serialNative
    })
  cmdToWebRTC(bytes);
};
