#!/usr/bin/env python3
"""Daemon launcher: double-fork to reparent to PID 1 (tini), then exec the server.
This survives the parent shell exiting."""
import os, sys, time, subprocess, signal

def daemonize(cmd, cwd, log_path, env=None):
    """Double-fork daemonization."""
    # First fork
    try:
        pid = os.fork()
    except OSError as e:
        sys.exit(1)
    if pid > 0:
        # Parent waits for the first child to signal it's ready
        os._exit(0)
    # First child: become session leader
    os.setsid()
    # Second fork
    try:
        pid = os.fork()
    except OSError:
        sys.exit(1)
    if pid > 0:
        os._exit(0)
    # Grandchild is now a daemon, reparented to PID 1
    # Redirect stdio
    sys.stdout.flush()
    sys.stderr.flush()
    devnull = os.open('/dev/null', os.O_RDWR)
    logfile = os.open(log_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o644)
    os.dup2(devnull, 0)
    os.dup2(logfile, 1)
    os.dup2(logfile, 2)
    os.close(devnull)
    os.close(logfile)
    # Change dir
    os.chdir(cwd)
    # Set up env
    full_env = dict(os.environ)
    if env:
        full_env.update(env)
    # Exec
    os.execvpe(cmd[0], cmd, full_env)

def is_port_open(port, host='127.0.0.1'):
    import socket
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.5)
        r = s.connect_ex((host, port))
        s.close()
        return r == 0
    except:
        return False

def kill_port(port):
    try:
        import subprocess
        r = subprocess.run(['fuser', '-k', f'{port}/tcp'], capture_output=True, timeout=5)
    except Exception:
        pass

if __name__ == '__main__':
    action = sys.argv[1] if len(sys.argv) > 1 else 'status'
    
    if action == 'start-next':
        port = 3000
        if is_port_open(port):
            print(f'Port {port} already in use')
            sys.exit(0)
        print('Starting Next.js dev server (daemon)...')
        daemonize(
            cmd=['node', '/home/z/my-project/node_modules/.bin/next', 'dev', '-p', '3000'],
            cwd='/home/z/my-project',
            log_path='/home/z/my-project/dev.log',
        )
        # execvpe replaces us, so we never get here
    
    elif action == 'start-sa':
        port = 3001
        if is_port_open(port):
            print(f'Port {port} already in use')
            sys.exit(0)
        print('Starting Story Alive server (daemon)...')
        env = {'NODE_ENV': 'production', 'PORT': '3001'}
        daemonize(
            cmd=['bun', 'server.ts'],
            cwd='/home/z/my-project/storyalive',
            log_path='/home/z/my-project/storyalive/sa-server.log',
            env=env,
        )
    
    elif action == 'status':
        print(f'Next.js (3000): {"UP" if is_port_open(3000) else "DOWN"}')
        print(f'Story Alive (3001): {"UP" if is_port_open(3001) else "DOWN"}')
        # Show pids
        try:
            r = subprocess.run(['pgrep', '-f', 'next-server'], capture_output=True, text=True)
            print(f'next-server PIDs: {r.stdout.strip() or "none"}')
        except: pass
        try:
            r = subprocess.run(['pgrep', '-f', 'bun server'], capture_output=True, text=True)
            print(f'sa-server PIDs: {r.stdout.strip() or "none"}')
        except: pass
    
    elif action == 'stop':
        kill_port(3000)
        kill_port(3001)
        print('Stopped servers on 3000 and 3001')
    
    elif action == 'restart':
        kill_port(3000)
        kill_port(3001)
        time.sleep(2)
        # Start SA first, then Next.js
        subprocess.Popen([sys.executable, __file__, 'start-sa'],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
        time.sleep(1)
        subprocess.Popen([sys.executable, __file__, 'start-next'],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
        print('Restart initiated')
    
    else:
        print(f'Usage: {sys.argv[0]} [start-next|start-sa|status|stop|restart]')
        sys.exit(1)
