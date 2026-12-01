import { XK852Power, XK852Mode } from './types';
import { rig } from './state.svelte';

// F1407400K  I2B   J9G0N0V0Z1H1S2

export function setReturnMsg(msg: string)
{
  // TODO:
  // X1 und X0 messages!
  rig.returnMsg2 = rig.returnMsg;
  rig.returnMsg = msg;
  if (msg == '\n T  \r') {
    rig.cm_error = false;
    rig.cm_code = null;
  }
  if (msg != '\n T  \r') {
    parseXK852Status(msg);
  }
}

function parseXK852Status(str: string) {
  const pattern : RegExp = new RegExp("^\n\\*F(\\d{7})K(.{2})I(.)B(...)J(.)G(.)N(.)V(.)Z(.)H(.)S(.)\r$");
  const matches : RegExpMatchArray | null = str.match(pattern);
  if (matches) {
    rig.time = Date.now ();
    rig.frequency = parseFrequency(matches[1]);
    rig.mode = parseMode(matches[3]);
    rig.power = parsePower(matches[11]);
  }
}

function parseFrequency(s: string) {
  return 10*Number(s);
}

function parsePower(s: string) {
  switch (s) {
    case '0' : return XK852Power.Off;
    case '1' : return XK852Power.RxOnly;
    case '2' : return XK852Power.Low;
    case '3' : return XK852Power.Mid;
    case '4' : return XK852Power.Full;
    default  : return null;
  }
}

function parseMode(s: string) {
  switch (s) {
    case '1' : return XK852Mode.AME;
    case '2' : return XK852Mode.USB;
    case '3' : return XK852Mode.LSB;
    case '5' : return XK852Mode.CW;
    case '6' : return XK852Mode.ISB;
    case '7' : return XK852Mode.FSK_LP;
    case '8' : return XK852Mode.FSK_MID;
    case '9' : return XK852Mode.FSK_HP;
    default  : return null;
  }
}
