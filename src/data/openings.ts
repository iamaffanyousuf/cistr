export interface OpeningEntry {
  eco: string;
  name: string;
  moves: string[];
}

export interface OpeningMatch {
  eco: string;
  name: string;
  matchedPly: number;
}

// Offline ECO opening & variation dictionary ordered and matched by longest SAN move prefix
const OPENINGS_DB: OpeningEntry[] = [
  // A00-A09: Flank Openings
  { eco: 'A00', name: "Polish Opening (Sokolsky)", moves: ['b4'] },
  { eco: 'A00', name: "Grob's Attack", moves: ['g4'] },
  { eco: 'A01', name: "Nimzowitsch-Larsen Attack", moves: ['b3'] },
  { eco: 'A02', name: "Bird's Opening", moves: ['f4'] },
  { eco: 'A03', name: "Bird's Opening: Dutch Variation", moves: ['f4', 'd5'] },
  { eco: 'A04', name: "Réti Opening", moves: ['Nf3'] },
  { eco: 'A06', name: "Réti Opening: Old Indian Attack", moves: ['Nf3', 'd5'] },
  { eco: 'A09', name: "Réti Opening: Advance Variation", moves: ['Nf3', 'd5', 'c4'] },

  // A10-A39: English Opening
  { eco: 'A10', name: "English Opening", moves: ['c4'] },
  { eco: 'A13', name: "English Opening: Agincourt Defense", moves: ['c4', 'e6'] },
  { eco: 'A15', name: "English Opening: Anglo-Indian Defense", moves: ['c4', 'Nf6'] },
  { eco: 'A16', name: "English Opening: Anglo-Grünfeld", moves: ['c4', 'Nf6', 'Nc3', 'd5'] },
  { eco: 'A20', name: "English Opening: Reversed Sicilian", moves: ['c4', 'e5'] },
  { eco: 'A22', name: "English Opening: Two Knights Variation", moves: ['c4', 'e5', 'Nc3', 'Nf6'] },
  { eco: 'A25', name: "English Opening: Closed System", moves: ['c4', 'e5', 'Nc3', 'Nc6'] },
  { eco: 'A30', name: "English Opening: Symmetrical Variation", moves: ['c4', 'c5'] },
  { eco: 'A34', name: "English Opening: Symmetrical, Four Knights", moves: ['c4', 'c5', 'Nc3', 'Nc6', 'Nf3', 'Nf6'] },

  // A40-A99: 1.d4 sidelines, Benoni, Dutch
  { eco: 'A40', name: "Queen's Pawn Game", moves: ['d4'] },
  { eco: 'A43', name: "Old Benoni Defense", moves: ['d4', 'c5'] },
  { eco: 'A45', name: "Trompowsky Attack", moves: ['d4', 'Nf6', 'Bg5'] },
  { eco: 'A46', name: "Torre Attack", moves: ['d4', 'Nf6', 'Nf3', 'e6', 'Bg5'] },
  { eco: 'A52', name: "Budapest Gambit", moves: ['d4', 'Nf6', 'c4', 'e5'] },
  { eco: 'A57', name: "Benko Gambit", moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'] },
  { eco: 'A60', name: "Modern Benoni", moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6'] },
  { eco: 'A80', name: "Dutch Defense", moves: ['d4', 'f5'] },
  { eco: 'A87', name: "Dutch Defense: Leningrad Variation", moves: ['d4', 'f5', 'c4', 'Nf6', 'g3', 'g6', 'Bg2', 'Bg7'] },

  // B00-B19: Uncommon 1.e4, Scandinavian, Alekhine, Pirc, Caro-Kann
  { eco: 'B00', name: "King's Pawn Opening", moves: ['e4'] },
  { eco: 'B00', name: "Nimzowitsch Defense", moves: ['e4', 'Nc6'] },
  { eco: 'B01', name: "Scandinavian Defense", moves: ['e4', 'd5'] },
  { eco: 'B01', name: "Scandinavian Defense: Mieses-Kotroc", moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5'] },
  { eco: 'B01', name: "Scandinavian Defense: Modern Variation", moves: ['e4', 'd5', 'exd5', 'Nf6'] },
  { eco: 'B02', name: "Alekhine's Defense", moves: ['e4', 'Nf6'] },
  { eco: 'B03', name: "Alekhine's Defense: Four Pawns Attack", moves: ['e4', 'Nf6', 'e5', 'Nd5', 'd4', 'd6', 'c4', 'Nb6', 'f4'] },
  { eco: 'B06', name: "Modern Defense", moves: ['e4', 'g6'] },
  { eco: 'B07', name: "Pirc Defense", moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3'] },
  { eco: 'B09', name: "Pirc Defense: Austrian Attack", moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'f4'] },
  { eco: 'B10', name: "Caro-Kann Defense", moves: ['e4', 'c6'] },
  { eco: 'B12', name: "Caro-Kann Defense: Advance Variation", moves: ['e4', 'c6', 'd4', 'd5', 'e5'] },
  { eco: 'B12', name: "Caro-Kann Defense: Advance, Tal Variation", moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'h4'] },
  { eco: 'B13', name: "Caro-Kann Defense: Exchange Variation", moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5'] },
  { eco: 'B14', name: "Caro-Kann Defense: Panov-Botvinnik Attack", moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'c4'] },
  { eco: 'B15', name: "Caro-Kann Defense: Tartakower Variation", moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nf6', 'Nxf6+', 'exf6'] },
  { eco: 'B18', name: "Caro-Kann Defense: Classical Variation", moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'] },

  // B20-B99: Sicilian Defense (Detailed variations including French, Taimanov, Najdorf, Dragon, etc.)
  { eco: 'B20', name: "Sicilian Defense", moves: ['e4', 'c5'] },
  { eco: 'B21', name: "Sicilian Defense: Smith-Morra Gambit", moves: ['e4', 'c5', 'd4', 'cxd4', 'c3'] },
  { eco: 'B21', name: "Sicilian Defense: McDonnell Attack", moves: ['e4', 'c5', 'f4'] },
  { eco: 'B22', name: "Sicilian Defense: Alapin Variation", moves: ['e4', 'c5', 'c3'] },
  { eco: 'B23', name: "Sicilian Defense: Closed", moves: ['e4', 'c5', 'Nc3'] },
  { eco: 'B23', name: "Sicilian Defense: Grand Prix Attack", moves: ['e4', 'c5', 'Nc3', 'Nc6', 'f4'] },
  { eco: 'B27', name: "Sicilian Defense: Hyperaccelerated Dragon", moves: ['e4', 'c5', 'Nf3', 'g6'] },
  { eco: 'B30', name: "Sicilian Defense: Old Sicilian", moves: ['e4', 'c5', 'Nf3', 'Nc6'] },
  { eco: 'B30', name: "Sicilian Defense: Rossolimo Variation", moves: ['e4', 'c5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'B32', name: "Sicilian Defense: Open", moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4'] },
  { eco: 'B33', name: "Sicilian Defense: Sveshnikov Variation", moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'] },
  { eco: 'B35', name: "Sicilian Defense: Accelerated Dragon", moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6'] },
  { eco: 'B40', name: "Sicilian Defense: French Variation", moves: ['e4', 'c5', 'Nf3', 'e6'] },
  { eco: 'B41', name: "Sicilian Defense: Kan Variation", moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'a6'] },
  { eco: 'B44', name: "Sicilian Defense: Taimanov Variation", moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6'] },
  { eco: 'B46', name: "Sicilian Defense: Taimanov, Bastrikov Variation", moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'a6'] },
  { eco: 'B48', name: "Sicilian Defense: Taimanov, Modern Line", moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'Qc7', 'Be3', 'a6'] },
  { eco: 'B50', name: "Sicilian Defense: Modern Variations", moves: ['e4', 'c5', 'Nf3', 'd6'] },
  { eco: 'B52', name: "Sicilian Defense: Canal-Sokolsky Attack", moves: ['e4', 'c5', 'Nf3', 'd6', 'Bb5+'] },
  { eco: 'B54', name: "Sicilian Defense: Open, 2...d6", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'] },
  { eco: 'B56', name: "Sicilian Defense: Classical Variation", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6'] },
  { eco: 'B60', name: "Sicilian Defense: Richter-Rauzer Attack", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6', 'Bg5'] },
  { eco: 'B70', name: "Sicilian Defense: Dragon Variation", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'] },
  { eco: 'B76', name: "Sicilian Defense: Dragon, Yugoslav Attack", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6', 'Be3', 'Bg7', 'f3'] },
  { eco: 'B80', name: "Sicilian Defense: Scheveningen Variation", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e6'] },
  { eco: 'B90', name: "Sicilian Defense: Najdorf Variation", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },
  { eco: 'B92', name: "Sicilian Defense: Najdorf, Opocensky Variation", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be2'] },
  { eco: 'B96', name: "Sicilian Defense: Najdorf, English Attack", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3'] },
  { eco: 'B97', name: "Sicilian Defense: Najdorf, Poisoned Pawn", moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Bg5', 'e6', 'f4', 'Qb6'] },

  // C00-C19: French Defense
  { eco: 'C00', name: "French Defense", moves: ['e4', 'e6'] },
  { eco: 'C01', name: "French Defense: Exchange Variation", moves: ['e4', 'e6', 'd4', 'd5', 'exd5', 'exd5'] },
  { eco: 'C02', name: "French Defense: Advance Variation", moves: ['e4', 'e6', 'd4', 'd5', 'e5'] },
  { eco: 'C03', name: "French Defense: Tarrasch Variation", moves: ['e4', 'e6', 'd4', 'd5', 'Nd2'] },
  { eco: 'C11', name: "French Defense: Classical Variation", moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6'] },
  { eco: 'C15', name: "French Defense: Winawer Variation", moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'] },

  // C20-C99: Open Games (1.e4 e5)
  { eco: 'C20', name: "King's Pawn Game", moves: ['e4', 'e5'] },
  { eco: 'C21', name: "Center Game", moves: ['e4', 'e5', 'd4', 'exd4'] },
  { eco: 'C23', name: "Bishop's Opening", moves: ['e4', 'e5', 'Bc4'] },
  { eco: 'C25', name: "Vienna Game", moves: ['e4', 'e5', 'Nc3'] },
  { eco: 'C29', name: "Vienna Gambit", moves: ['e4', 'e5', 'Nc3', 'Nf6', 'f4'] },
  { eco: 'C30', name: "King's Gambit", moves: ['e4', 'e5', 'f4'] },
  { eco: 'C33', name: "King's Gambit Accepted", moves: ['e4', 'e5', 'f4', 'exf4'] },
  { eco: 'C40', name: "King's Knight Opening", moves: ['e4', 'e5', 'Nf3'] },
  { eco: 'C41', name: "Philidor Defense", moves: ['e4', 'e5', 'Nf3', 'd6'] },
  { eco: 'C42', name: "Petrov's Defense", moves: ['e4', 'e5', 'Nf3', 'Nf6'] },
  { eco: 'C44', name: "Scotch Game", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'] },
  { eco: 'C45', name: "Scotch Game: Classical", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4'] },
  { eco: 'C46', name: "Three Knights Opening", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3'] },
  { eco: 'C47', name: "Four Knights Game", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'] },
  { eco: 'C50', name: "Italian Game", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { eco: 'C50', name: "Italian Game: Giuoco Pianissimo", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3'] },
  { eco: 'C51', name: "Italian Game: Evans Gambit", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4'] },
  { eco: 'C53', name: "Italian Game: Giuoco Piano", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] },
  { eco: 'C55', name: "Italian Game: Two Knights Defense", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] },
  { eco: 'C57', name: "Italian Game: Fried Liver Attack", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7'] },
  { eco: 'C60', name: "Ruy Lopez", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'C65', name: "Ruy Lopez: Berlin Defense", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'] },
  { eco: 'C68', name: "Ruy Lopez: Exchange Variation", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6'] },
  { eco: 'C70', name: "Ruy Lopez: Morphy Defense", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'] },
  { eco: 'C78', name: "Ruy Lopez: Morphy Defense, Arkhangelsk", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'b5', 'Bb3', 'Bb7'] },
  { eco: 'C84', name: "Ruy Lopez: Closed", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'] },
  { eco: 'C89', name: "Ruy Lopez: Marshall Attack", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'O-O', 'c3', 'd5'] },
  { eco: 'C92', name: "Ruy Lopez: Closed, Zaitsev / Breyer", moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3'] },

  // D00-D99: Closed Games & Grünfeld
  { eco: 'D00', name: "Queen's Pawn Game: Mason / Blackmar", moves: ['d4', 'd5'] },
  { eco: 'D02', name: "London System", moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'] },
  { eco: 'D02', name: "London System", moves: ['d4', 'd5', 'Bf4'] },
  { eco: 'D04', name: "Colle System", moves: ['d4', 'd5', 'Nf3', 'Nf6', 'e3'] },
  { eco: 'D06', name: "Queen's Gambit", moves: ['d4', 'd5', 'c4'] },
  { eco: 'D07', name: "Queen's Gambit Declined: Chigorin Defense", moves: ['d4', 'd5', 'c4', 'Nc6'] },
  { eco: 'D10', name: "Slav Defense", moves: ['d4', 'd5', 'c4', 'c6'] },
  { eco: 'D15', name: "Slav Defense: Three Knights", moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3'] },
  { eco: 'D20', name: "Queen's Gambit Accepted", moves: ['d4', 'd5', 'c4', 'dxc4'] },
  { eco: 'D30', name: "Queen's Gambit Declined", moves: ['d4', 'd5', 'c4', 'e6'] },
  { eco: 'D35', name: "Queen's Gambit Declined: Exchange Variation", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5'] },
  { eco: 'D37', name: "Queen's Gambit Declined: Classical", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3'] },
  { eco: 'D43', name: "Semi-Slav Defense", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3', 'c6'] },
  { eco: 'D52', name: "Queen's Gambit Declined: Cambridge Springs", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Nbd7', 'e3', 'c6', 'Nf3', 'Qa5'] },
  { eco: 'D70', name: "Grünfeld Defense", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'] },
  { eco: 'D85', name: "Grünfeld Defense: Exchange Variation", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3', 'bxc3'] },

  // E00-E99: Indian Defenses
  { eco: 'E00', name: "Indian Defense", moves: ['d4', 'Nf6', 'c4', 'e6'] },
  { eco: 'E01', name: "Catalan Opening", moves: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2'] },
  { eco: 'E11', name: "Bogo-Indian Defense", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'Bb4+'] },
  { eco: 'E12', name: "Queen's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'] },
  { eco: 'E20', name: "Nimzo-Indian Defense", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { eco: 'E32', name: "Nimzo-Indian Defense: Classical", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'Qc2'] },
  { eco: 'E46', name: "Nimzo-Indian Defense: Rubinstein System", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3'] },
  { eco: 'E60', name: "King's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'g6'] },
  { eco: 'E62', name: "King's Indian Defense: Fianchetto", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'Nf3', 'd6', 'g3'] },
  { eco: 'E70', name: "King's Indian Defense: Normal Variation", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'] },
  { eco: 'E80', name: "King's Indian Defense: Sämisch Variation", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'f3'] },
  { eco: 'E92', name: "King's Indian Defense: Classical Variation", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5'] },
  { eco: 'E97', name: "King's Indian Defense: Mar del Plata", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5', 'O-O', 'Nc6', 'd5', 'Ne7'] },
];

export function identifyOpening(sanMoves: string[]): OpeningMatch {
  let best: OpeningMatch = {
    eco: 'A00',
    name: 'Starting Position',
    matchedPly: 0,
  };

  if (sanMoves.length === 0) return best;

  for (const entry of OPENINGS_DB) {
    if (entry.moves.length > sanMoves.length) continue;
    let matches = true;
    for (let i = 0; i < entry.moves.length; i++) {
      // Strip check/mate symbols (+, #) for resilient matching
      const a = sanMoves[i].replace(/[+#]/g, '');
      const b = entry.moves[i].replace(/[+#]/g, '');
      if (a !== b) {
        matches = false;
        break;
      }
    }
    if (matches && entry.moves.length >= best.matchedPly) {
      best = {
        eco: entry.eco,
        name: entry.name,
        matchedPly: entry.moves.length,
      };
    }
  }

  if (best.matchedPly === 0 && sanMoves.length > 0) {
    best = {
      eco: 'A00',
      name: 'Uncommon Opening',
      matchedPly: 0,
    };
  }

  return best;
}

export function isOpeningBookPly(sanMovesUpToPly: string[]): boolean {
  const match = identifyOpening(sanMovesUpToPly);
  return match.matchedPly === sanMovesUpToPly.length && sanMovesUpToPly.length > 0;
}
