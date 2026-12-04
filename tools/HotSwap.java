/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// Sends changed classes into a running JVM over JDWP (JDI). Started by tools/HotSwapTooling.js
// with the server's own JVM, as a single source file:
//   java HotSwap.java <debugPort> <classesDir> <manifest> <startedAtMillis>
// The manifest lists class files (relative to classesDir), one per line: the ones the build wrote.
// Exit 0 swapped or nothing to do, 2 the JVM refused, 3 could not attach. Any other exit is a failure of this helper.
// It prints one result line, with the time since startedAtMillis (the whole --swap run, build included). A line that says
// "restart needed (why)" is last: the next step and the reason.
import com.sun.jdi.*;
import com.sun.jdi.connect.*;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.file.*;
import java.util.*;
import java.util.stream.*;

public class HotSwap {
  public static void main(String[] a) throws Exception {
    int port = Integer.parseInt(a[0]);
    Path root = Paths.get(a[1]);
    long started = Long.parseLong(a[3]);
    List<String> files = Files.readAllLines(Paths.get(a[2])).stream().filter(s -> ! s.isBlank()).collect(Collectors.toList());

    VirtualMachine vm;
    try {
      AttachingConnector c = Bootstrap.virtualMachineManager().attachingConnectors().stream()
        .filter(x -> x.transport().name().equals("dt_socket")).findFirst().get();
      Map<String, Connector.Argument> args = c.defaultArguments();
      args.get("hostname").setValue("127.0.0.1");
      args.get("port").setValue(String.valueOf(port));
      vm = c.attach(args);
    } catch ( Exception e ) {
      System.out.println("cannot attach to the debug port 127.0.0.1:" + port + " (is the server running with --hot-swap? another debugger may be attached): " + e.getMessage());
      System.exit(3);
      return;
    }

    try {
      if ( ! vm.canRedefineClasses() ) {
        System.out.println("restart needed (this JVM cannot redefine classes): start the server with --hot-swap on a JetBrains Runtime");
        System.exit(2);
      }
      Map<ReferenceType, byte[]> swap = new LinkedHashMap<>();
      Map<ReferenceType, Shape> before = new HashMap<>();
      int notLoaded = 0, gone = 0;
      for ( String rel : files ) {
        String name = rel.substring(0, rel.length() - ".class".length()).replace('/', '.');
        // A class listed earlier and gone since (its source was removed): nothing to send.
        if ( ! Files.exists(root.resolve(rel)) ) { gone++; continue; }
        byte[] bytes = Files.readAllBytes(root.resolve(rel));
        // Every class loader may hold the class: redefine each copy.
        List<ReferenceType> types = vm.classesByName(name);
        if ( types.isEmpty() ) { notLoaded++; continue; }
        for ( ReferenceType t : types ) {
          swap.put(t, bytes);
          before.put(t, new Shape(vm, t));
        }
      }
      if ( swap.isEmpty() ) {
        System.out.println("nothing to swap: none of the " + files.size() + " changed classes is loaded in the server yet (" + seconds(started) + ")");
        return;
      }
      // The server's value of a constant is read before the swap: the JVM may or may not take the new one into the field.
      Set<ReferenceType> constants = new HashSet<>();
      for ( Map.Entry<ReferenceType, byte[]> e : swap.entrySet() ) if ( constantsChanged(e.getKey(), e.getValue()) ) constants.add(e.getKey());
      try {
        vm.redefineClasses(swap);
      } catch ( UnsupportedOperationException | LinkageError | InternalException | ClassNotPreparedException e ) {
        // For example a changed class hierarchy or schema, or classes built for a newer Java than the server runs.
        String hint = String.valueOf(e).contains("Error: 113") ? " (JDWP 113: the classes may be built for a newer Java than the server runs, see --java-release)" : "";
        System.out.println("restart needed (the JVM refused the swap: " + e + hint + ")");
        System.exit(2);
      }
      // New instance fields and methods are live at once on a JetBrains Runtime (new instance fields start at their
      // default, null/0/false, in objects that already exist). Only static state needs a restart: the static
      // initializer does not run again, so a changed static value stays old.
      Set<String> fields = new TreeSet<>(), values = new TreeSet<>(), shape = new TreeSet<>();
      for ( ReferenceType t : swap.keySet() ) {
        Shape was = before.get(t), now = new Shape(vm, t);
        boolean read = now.clinit != null && was.clinit != null;
        if ( ! now.statics.equals(was.statics) ) fields.add(t.name());
        // Bytecodes that could not be read leave the member set as the only sign.
        else if ( read ? ! now.clinit.equals(was.clinit) : ! now.members.equals(was.members) ) ( read ? values : shape ).add(t.name());
        else if ( constants.contains(t) ) values.add(t.name());
      }
      String also = ( notLoaded > 0 ? ", " + notLoaded + " not loaded yet" : "" ) + ( gone > 0 ? ", " + gone + " no longer exist" : "" );
      System.out.println("swapped " + swap.size() + " classes" + also + ( also.isEmpty() ? "" : "," ) + " in " + seconds(started));
      List<String> why = new ArrayList<>();
      if ( ! fields.isEmpty() ) why.add("new or removed static fields in " + String.join(", ", fields));
      if ( ! values.isEmpty() ) why.add("static values changed in " + String.join(", ", values));
      if ( ! shape.isEmpty() ) why.add("new or removed fields or methods in " + String.join(", ", shape));
      if ( ! why.isEmpty() ) System.out.println("restart needed (" + String.join("; ", why) + "): the code is built but not live; restart the server");
    } finally {
      vm.dispose();
    }
  }

  // Time since the --swap run started, as "4.1 s".
  static String seconds(long started) {
    return String.format(Locale.ROOT, "%.1f s", ( System.currentTimeMillis() - started ) / 1000.0);
  }

  // What a class looked like at one moment.
  static class Shape {
    Set<String> statics = new TreeSet<>(), members;
    // The static initializer as text with its constant pool references spelled out, "" when there is none, null when unreadable.
    String clinit;

    Shape(VirtualMachine vm, ReferenceType t) {
      for ( Field f : t.fields() ) if ( f.isStatic() ) statics.add(f.name() + f.signature());
      members = members(t);
      try {
        if ( ! vm.canGetBytecodes() || ! vm.canGetConstantPool() ) return;
        // methods(), not methodsByName(): that one includes the superclass's <clinit>, read against this pool.
        List<Method> m = t.methods().stream().filter(x -> x.name().equals("<clinit>")).toList();
        if ( m.isEmpty() ) { clinit = ""; return; }
        ByteBuffer pool = ByteBuffer.allocate(2 + t.constantPool().length).putShort((short) t.constantPoolCount()).put(t.constantPool());
        pool.flip();
        // Raw bytecodes name constants by index, and an index moves when any method gains a literal: compare the names.
        clinit = digest(readPool(pool), m.get(0).bytecodes());
      } catch ( RuntimeException e ) {
        clinit = null;
      }
    }
  }

  // A pool's text is modified UTF-8 (JVMS 4.4.7), which DataInputStream.readUTF reads: its length prefix is the
  // entry's own. Plain UTF-8 decodes \0 and characters past the BMP differently.
  static String modifiedUtf8(ByteBuffer b) {
    int n = b.getShort() & 0xffff;
    byte[] u = new byte[n + 2];
    u[0] = (byte) ( n >> 8 );
    u[1] = (byte) n;
    b.get(u, 2, n);
    try {
      return new DataInputStream(new ByteArrayInputStream(u)).readUTF();
    } catch ( IOException e ) {
      throw new UncheckedIOException(e);
    }
  }

  // Constant pool entries as text, by index. A class file's pool, or the JVM's: the count, then the entries.
  static String[] readPool(ByteBuffer b) {
    int count = b.getShort() & 0xffff;
    String[] text = new String[count];
    int[][] refs = new int[count][];
    int[] tags = new int[count];
    for ( int i = 1 ; i < count ; i++ ) {
      int tag = tags[i] = b.get() & 0xff;
      switch ( tag ) {
        case 1: text[i] = modifiedUtf8(b); break;
        case 3: case 4: text[i] = tag + ":" + b.getInt(); break;
        case 5: case 6: text[i] = tag + ":" + b.getLong(); i++; break;
        case 7: case 8: case 16: case 19: case 20: refs[i] = new int[] { b.getShort() & 0xffff }; break;
        // The first number of a method handle, dynamic or invokedynamic entry is not a pool index.
        case 15: refs[i] = new int[] { -( b.get() & 0xff ) - 1, b.getShort() & 0xffff }; break;
        case 9: case 10: case 11: case 12: refs[i] = new int[] { b.getShort() & 0xffff, b.getShort() & 0xffff }; break;
        case 17: case 18: refs[i] = new int[] { -( b.getShort() & 0xffff ) - 1, b.getShort() & 0xffff }; break;
        default: throw new IllegalStateException("constant pool tag " + tag);
      }
    }
    for ( int i = 1 ; i < count ; i++ ) if ( text[i] == null && refs[i] != null ) text[i] = spell(i, text, refs, tags, 0);
    return text;
  }

  static String spell(int i, String[] text, int[][] refs, int[] tags, int depth) {
    if ( text[i] != null ) return text[i];
    if ( depth > 8 ) return "?";
    StringBuilder s = new StringBuilder().append(tags[i]).append('(');
    for ( int r : refs[i] ) s.append(r < 0 ? String.valueOf(-r - 1) : spell(r, text, refs, tags, depth + 1)).append(',');
    return s.append(')').toString();
  }

  static int u2(byte[] c, int i) { return ( c[i] & 0xff ) << 8 | c[i + 1] & 0xff; }
  static int u4(byte[] c, int i) { return u2(c, i) << 16 | u2(c, i + 2); }

  // Bytecodes as text, each constant pool operand replaced by the constant it names.
  static String digest(String[] pool, byte[] c) {
    StringBuilder d = new StringBuilder();
    for ( int i = 0 ; i < c.length ; ) {
      int op = c[i] & 0xff, len = 1, from = i + 1;
      d.append(op);
      if ( op == 0x12 ) { len = 2; d.append(' ').append(pool[c[i + 1] & 0xff]); from = i + 2; }
      else if ( op == 0x13 || op == 0x14 || op >= 0xb2 && op <= 0xba || op == 0xbb || op == 0xbd || op == 0xc0 || op == 0xc1 || op == 0xc5 ) {
        len = op == 0xb9 || op == 0xba ? 5 : op == 0xc5 ? 4 : 3;
        d.append(' ').append(pool[u2(c, i + 1)]);
        from = i + 3;
      }
      else if ( op == 0xaa ) {
        int base = i + 1 + ( 4 - ( i + 1 ) % 4 ) % 4;
        len = base + 12 + ( u4(c, base + 8) - u4(c, base + 4) + 1 ) * 4 - i;
      }
      else if ( op == 0xab ) {
        int base = i + 1 + ( 4 - ( i + 1 ) % 4 ) % 4;
        len = base + 8 + u4(c, base + 4) * 8 - i;
      }
      else if ( op == 0xc4 ) len = ( c[i + 1] & 0xff ) == 0x84 ? 6 : 4;
      else if ( op == 0xc8 || op == 0xc9 ) len = 5;
      else if ( op == 0x10 || op >= 0x15 && op <= 0x19 || op >= 0x36 && op <= 0x3a || op == 0xa9 || op == 0xbc ) len = 2;
      else if ( op == 0x11 || op == 0x84 || op >= 0x99 && op <= 0xa8 || op == 0xc6 || op == 0xc7 ) len = 3;
      for ( int k = from ; k < i + len ; k++ ) d.append(' ').append(c[k] & 0xff);
      d.append(';');
      i += len;
    }
    return d.toString();
  }

  // True when a static final field has a constant (a ConstantValue in the class file, which the static
  // initializer never sets) that is not the value the server holds now. Not checked after the swap: see the caller.
  static boolean constantsChanged(ReferenceType t, byte[] file) {
    try {
      ByteBuffer b = ByteBuffer.wrap(file);
      b.getInt(); b.getInt();
      String[] pool = readPool(b);
      b.position(b.position() + 6);
      int interfaces = b.getShort() & 0xffff;
      b.position(b.position() + 2 * interfaces);
      for ( int n = b.getShort() & 0xffff ; n > 0 ; n-- ) {
        int access = b.getShort() & 0xffff;
        String name = pool[b.getShort() & 0xffff];
        b.getShort();
        String constant = null;
        for ( int a = b.getShort() & 0xffff ; a > 0 ; a-- ) {
          String attr = pool[b.getShort() & 0xffff];
          int size = b.getInt(), end = b.position() + size;
          if ( attr.equals("ConstantValue") && ( access & 0x8 ) != 0 ) constant = pool[b.getShort() & 0xffff];
          b.position(end);
        }
        Field f = constant == null ? null : t.fieldByName(name);
        if ( f != null && ! constant.equals(live(t.getValue(f))) ) return true;
      }
    } catch ( RuntimeException e ) {
      // A class file or value this cannot read says nothing.
    }
    return false;
  }

  // A live value as the constant pool would spell the constant it came from; null for anything else.
  static String live(Value v) {
    if ( v instanceof StringReference ) return "8(" + ( (StringReference) v ).value() + ",)";
    if ( v instanceof LongValue ) return "5:" + ( (LongValue) v ).value();
    if ( v instanceof DoubleValue ) return "6:" + Double.doubleToRawLongBits(( (DoubleValue) v ).value());
    if ( v instanceof FloatValue ) return "4:" + Float.floatToRawIntBits(( (FloatValue) v ).value());
    if ( v instanceof BooleanValue ) return "3:" + ( ( (BooleanValue) v ).value() ? 1 : 0 );
    if ( v instanceof PrimitiveValue ) return "3:" + ( (PrimitiveValue) v ).intValue();
    return null;
  }

  // The fields and methods a class declares, as name+signature.
  static Set<String> members(ReferenceType t) {
    Set<String> s = new TreeSet<>();
    for ( Field f : t.fields() ) s.add("f " + f.name() + f.signature());
    // Lambda bodies are synthetic methods whose names shift with any edit: not a change of the class's shape.
    for ( Method m : t.methods() ) if ( ! m.isSynthetic() && ! m.name().startsWith("lambda$") ) s.add("m " + m.name() + m.signature());
    return s;
  }
}
