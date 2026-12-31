// Appends every MIDI message of one input to <root>/events/<host>/<date>.tsv.
// docs/piano.md describes the format.

#include <CoreMIDI/CoreMIDI.h>
#include <dispatch/dispatch.h>
#include <errno.h>
#include <fcntl.h>
#include <libproc.h>
#include <mach/mach_time.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

static CFStringRef source_name;
static char directory[1024];
static dispatch_queue_t writer;
static mach_timebase_info_data_t timebase;
static MIDIPortRef port;
static MIDIEndpointRef connected;

static void say(const char *message) {
  char now[32];
  time_t seconds = time(NULL);
  strftime(now, sizeof now, "%Y-%m-%d %H:%M:%S", localtime(&seconds));
  fprintf(stderr, "%s %s\n", now, message);
}

// The host clock stops while the Mac sleeps, so the offset to wall time is
// taken for every packet.
static int64_t wall_us(MIDITimeStamp stamp) {
  struct timespec now;
  clock_gettime(CLOCK_REALTIME, &now);
  int64_t us = (int64_t)now.tv_sec * 1000000 + now.tv_nsec / 1000;
  if (stamp == 0) return us;
  int64_t ticks_ago = (int64_t)(mach_absolute_time() - stamp);
  return us - ticks_ago * timebase.numer / timebase.denom / 1000;
}

// Runs on the writer queue. Takes ownership of bytes.
static void append(int64_t us, const char *event, char *bytes) {
  time_t seconds = us / 1000000;
  char date[16], path[1100];
  strftime(date, sizeof date, "%Y-%m-%d", localtime(&seconds));
  snprintf(path, sizeof path, "%s/%s.tsv", directory, date);
  int fd = open(path, O_WRONLY | O_APPEND | O_CREAT, 0644);
  if (fd < 0 || dprintf(fd, "%lld\t%s\t%s\n", (long long)us, event, bytes ? bytes : "") < 0) {
    char message[1300];
    snprintf(message, sizeof message, "could not write %s: %s", path, strerror(errno));
    say(message);
  }
  if (fd >= 0) close(fd);
  free(bytes);
}

static void received(const MIDIPacketList *list, void *unused, void *unused_source) {
  const MIDIPacket *packet = &list->packet[0];
  for (UInt32 i = 0; i < list->numPackets; i++, packet = MIDIPacketNext(packet)) {
    char *bytes = malloc(packet->length * 3 + 1);
    size_t length = 0;
    for (UInt16 j = 0; j < packet->length; j++) {
      Byte byte = packet->data[j];
      // Clock and active sensing repeat several times a second in silence.
      if (byte == 0xF8 || byte == 0xFE) continue;
      length += sprintf(bytes + length, length ? " %02x" : "%02x", byte);
    }
    if (length == 0) {
      free(bytes);
      continue;
    }
    int64_t us = wall_us(packet->timeStamp);
    dispatch_async(writer, ^{ append(us, "midi", bytes); });
  }
}

static MIDIEndpointRef find_source(void) {
  for (ItemCount i = 0; i < MIDIGetNumberOfSources(); i++) {
    MIDIEndpointRef source = MIDIGetSource(i);
    SInt32 offline = 0;
    MIDIObjectGetIntegerProperty(source, kMIDIPropertyOffline, &offline);
    CFStringRef name = NULL;
    MIDIObjectGetStringProperty(source, kMIDIPropertyName, &name);
    bool matches = !offline && name && CFEqual(name, source_name);
    if (name) CFRelease(name);
    if (matches) return source;
  }
  return 0;
}

static void update_connection(void) {
  MIDIEndpointRef source = find_source();
  if (source == connected) return;
  int64_t us = wall_us(0);
  if (connected) {
    MIDIPortDisconnectSource(port, connected);
    connected = 0;
    say("disconnected");
    dispatch_async(writer, ^{ append(us, "disconnect", NULL); });
  }
  if (source) {
    if (MIDIPortConnectSource(port, source, NULL) != noErr) {
      say("could not connect");
      return;
    }
    connected = source;
    say("connected");
    dispatch_async(writer, ^{ append(us, "connect", NULL); });
  }
}

static void notified(const MIDINotification *message, void *unused) {
  if (message->messageID == kMIDIMsgSetupChanged) update_connection();
}

// A client gets no events and no notice once its MIDI server dies, so exit and
// let launchd start a new one.
static bool exit_with_midi_server(void) {
  static pid_t pids[16384];
  int count = proc_listallpids(pids, sizeof pids);
  for (int i = 0; i < count; i++) {
    char name[64] = "";
    proc_name(pids[i], name, sizeof name);
    if (strcmp(name, "MIDIServer") != 0) continue;
    dispatch_source_t exited = dispatch_source_create(DISPATCH_SOURCE_TYPE_PROC, pids[i], DISPATCH_PROC_EXIT, writer);
    dispatch_source_set_event_handler(exited, ^{
      say("the MIDI server exited");
      exit(1);
    });
    dispatch_resume(exited);
    return true;
  }
  return false;
}

int main(int argc, char **argv) {
  if (argc != 3) {
    fprintf(stderr, "usage: %s <source name> <root>\n", argv[0]);
    return 2;
  }
  source_name = CFStringCreateWithCString(NULL, argv[1], kCFStringEncodingUTF8);
  char host[256];
  gethostname(host, sizeof host);
  host[strcspn(host, ".")] = 0;
  const char *parts[] = {argv[2], "events", host};
  for (int i = 0; i < 3; i++) {
    if (i) strlcat(directory, "/", sizeof directory);
    strlcat(directory, parts[i], sizeof directory);
    if (mkdir(directory, 0755) && errno != EEXIST) {
      perror(directory);
      return 1;
    }
  }

  mach_timebase_info(&timebase);
  writer = dispatch_queue_create("writer", DISPATCH_QUEUE_SERIAL);
  MIDIClientRef client;
  if (MIDIClientCreate(CFSTR("piano-recorder"), notified, NULL, &client) != noErr ||
      MIDIInputPortCreate(client, CFSTR("in"), received, NULL, &port) != noErr) {
    say("could not reach the MIDI server");
    return 1;
  }
  if (!exit_with_midi_server()) {
    say("could not find the MIDI server");
    return 1;
  }
  say("started");
  update_connection();
  CFRunLoopRun();
}
