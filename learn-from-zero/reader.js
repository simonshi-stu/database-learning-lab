"use strict";

// Keep the listing, the clipboard text and the step-to-line map on one source.
function listing(fnOrString) {
  const source = String(fnOrString).replace(/\r\n?/g, "\n");
  return source.split("\n").filter(line => !line.trimStart().startsWith("record(")).map(raw => {
    const marker = /\s*\/\/ @(\w+)\s*$/.exec(raw);
    return {text: marker ? raw.slice(0, marker.index) : raw, tag: marker?.[1]};
  });
}

function highlightCode(text, lang = "js") {
  const result = document.createDocumentFragment();
  const py = lang === "py";
  const words = py ? "def|with|as|raise|if|elif|else|return|for|in|not|and|or|None|True|False|import|from|class|try|except|yield|is|while|lambda"
    : "function|const|let|new|if|else|return|while|for|of|continue|true|false|null|undefined";
  const ops = py ? "!=|==|<=|>=|\\+=|-=|\\+\\+|//|and|or|not|in|is|[<>=!]" : "!==|===|<=|>=|=>|\\+=|-=|\\+\\+|&&|\\|\\||[<>=!]";
  const comment = py ? "#.*" : "//.*";
  const pattern = new RegExp(`(${comment})|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')|(\\b(?:${words})\\b)|(\\b\\d+\\b)|(${ops})`, "g");
  let end = 0;
  for (const m of text.matchAll(pattern)) {
    result.append(text.slice(end, m.index));
    const span = document.createElement("span");
    span.className = "tok-" + ["comment","string","keyword","number","operator"][m.slice(1).findIndex(Boolean)];
    span.textContent = m[0];
    result.append(span);
    end = m.index + m[0].length;
  }
  result.append(text.slice(end));
  return result;
}

function installListing(source, lines) {
  const tags = new Map();
  source.replaceChildren(...lines.map(({text, tag}, i) => {
    const row = document.createElement("div");
    row.className = "line";
    row.dataset.line = String(i + 1);
    if (tag) {
      if (tags.has(tag)) throw new Error("Duplicate source tag: " + tag);
      row.dataset.tag = tag;
      tags.set(tag, row);
    }
    const number = document.createElement("span");
    number.className = "ln";
    number.setAttribute("aria-hidden", "true");
    number.textContent = row.dataset.line;
    const code = document.createElement("code");
    code.append(highlightCode(text));
    row.append(number, code);
    return row;
  }));
  return tags;
}

function revealLine(source, row) {
  if (!row || !source.clientHeight) return;
  const top = row.offsetTop, bottom = top + row.offsetHeight;
  if (top < source.scrollTop || bottom > source.scrollTop + source.clientHeight) {
    source.scrollTop = top - (source.clientHeight - row.offsetHeight) / 2;
  }
}
