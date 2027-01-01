# Dentro del aislamiento, taskkill no puede preguntarle a Windows quién abrió a quién. Esto cierra el mismo árbol.
$pidArgument = [array]::FindIndex([string[]]$args, [Predicate[string]] { param($item) $item -ieq '/pid' })
$root = [uint32]$args[$pidArgument + 1]
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Tree {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Entry { public uint size, usage, id; public IntPtr heap; public uint module, threads, parent; public int priority; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string file; }
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint id);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snapshot, ref Entry entry);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snapshot, ref Entry entry);
  public static uint[] Of(uint root) {
    var all = new List<Entry>(); var entry = new Entry(); entry.size = (uint)Marshal.SizeOf(typeof(Entry));
    var snapshot = CreateToolhelp32Snapshot(2, 0);
    for (var more = Process32FirstW(snapshot, ref entry); more; more = Process32NextW(snapshot, ref entry)) all.Add(entry);
    var found = new List<uint> { root };
    for (var i = 0; i < found.Count; i++) foreach (var item in all) if (item.parent == found[i] && item.id != 0 && !found.Contains(item.id)) found.Add(item.id);
    return found.ToArray();
  }
}
'@
foreach ($id in [Tree]::Of($root)) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
exit 0
