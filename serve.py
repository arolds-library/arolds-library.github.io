#!/usr/bin/env python3
"""Tiny static server for Arold's Library.

    python3 serve.py [port]

The site also works by opening index.html directly; this is only here for
people who prefer a http://localhost address (it revalidates files on every
load, so edits show up on refresh).
"""
import functools
import http.server
import os
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    # Keep a connection open between requests, so a shelf full of covers does
    # not need a new connection for every image.
    protocol_version = "HTTP/1.1"

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    # A browser opens several connections at once. The default queue of five
    # can turn some of them away, which shows up as a missing cover.
    request_queue_size = 128


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 4173
    root = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(Handler, directory=root)
    with Server(("127.0.0.1", port), handler) as httpd:
        print("Arold's Library is running at http://localhost:%d" % port, flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()
