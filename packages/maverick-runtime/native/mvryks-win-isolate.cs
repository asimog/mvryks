using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;

namespace MvryksWinIsolate
{
    internal static class Native
    {
        public const uint TOKEN_DUPLICATE = 0x0002;
        public const uint TOKEN_QUERY = 0x0008;
        public const uint TOKEN_ASSIGN_PRIMARY = 0x0001;
        public const uint TOKEN_ADJUST_DEFAULT = 0x0080;
        public const uint TOKEN_ADJUST_SESSIONID = 0x0100;
        public const uint TOKEN_ALL_ACCESS_RESTRICTED = TOKEN_DUPLICATE | TOKEN_QUERY | TOKEN_ASSIGN_PRIMARY | TOKEN_ADJUST_DEFAULT | TOKEN_ADJUST_SESSIONID;

        public const uint DISABLE_MAX_PRIVILEGE = 0x1;

        public const uint CREATE_SUSPENDED = 0x00000004;
        public const uint DETACHED_PROCESS = 0x00000008;
        public const uint CREATE_UNICODE_ENVIRONMENT = 0x00000400;
        public const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000;

        public const uint STARTF_USESTDHANDLES = 0x00000100;
        public const uint HANDLE_FLAG_INHERIT = 0x00000001;
        public const uint INFINITE = 0xFFFFFFFF;

        public static readonly IntPtr PROC_THREAD_ATTRIBUTE_HANDLE_LIST = new IntPtr(0x00020002);

        public const int JobObjectExtendedLimitInformation = 9;
        public const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;
        public const uint JOB_OBJECT_LIMIT_ACTIVE_PROCESS = 0x00000008;

        public const uint GENERIC_READ = 0x80000000;
        public const uint FILE_SHARE_READ = 0x00000001;
        public const uint FILE_SHARE_WRITE = 0x00000002;
        public const uint OPEN_EXISTING = 3;

        [StructLayout(LayoutKind.Sequential)]
        public struct SECURITY_ATTRIBUTES
        {
            public int nLength;
            public IntPtr lpSecurityDescriptor;
            [MarshalAs(UnmanagedType.Bool)]
            public bool bInheritHandle;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct SID_AND_ATTRIBUTES
        {
            public IntPtr Sid;
            public uint Attributes;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct STARTUPINFOW
        {
            public int cb;
            public string lpReserved;
            public string lpDesktop;
            public string lpTitle;
            public int dwX;
            public int dwY;
            public int dwXSize;
            public int dwYSize;
            public int dwXCountChars;
            public int dwYCountChars;
            public int dwFillAttribute;
            public uint dwFlags;
            public short wShowWindow;
            public short cbReserved2;
            public IntPtr lpReserved2;
            public IntPtr hStdInput;
            public IntPtr hStdOutput;
            public IntPtr hStdError;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct STARTUPINFOEXW
        {
            public STARTUPINFOW StartupInfo;
            public IntPtr lpAttributeList;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct PROCESS_INFORMATION
        {
            public IntPtr hProcess;
            public IntPtr hThread;
            public uint dwProcessId;
            public uint dwThreadId;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GetCurrentProcess();

        [DllImport("advapi32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool OpenProcessToken(IntPtr ProcessHandle, uint DesiredAccess, out IntPtr TokenHandle);

        [DllImport("advapi32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetTokenInformation(IntPtr TokenHandle, int TokenInformationClass, IntPtr TokenInformation, int TokenInformationLength, out int ReturnLength);

        [DllImport("advapi32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool CreateRestrictedToken(
            IntPtr ExistingTokenHandle,
            uint Flags,
            uint DisableSidCount,
            SID_AND_ATTRIBUTES[] SidsToDisable,
            uint DeletePrivilegeCount,
            IntPtr PrivilegesToDelete,
            uint RestrictedSidCount,
            SID_AND_ATTRIBUTES[] SidsToRestrict,
            out IntPtr NewTokenHandle);

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool ConvertStringSidToSidW(string StringSid, out IntPtr Sid);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr LocalFree(IntPtr hMem);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool CreatePipe(out IntPtr hReadPipe, out IntPtr hWritePipe, ref SECURITY_ATTRIBUTES lpPipeAttributes, uint nSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetHandleInformation(IntPtr hObject, uint dwMask, uint dwFlags);

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern IntPtr CreateFileW(
            string lpFileName,
            uint dwDesiredAccess,
            uint dwShareMode,
            ref SECURITY_ATTRIBUTES lpSecurityAttributes,
            uint dwCreationDisposition,
            uint dwFlagsAndAttributes,
            IntPtr hTemplateFile);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool InitializeProcThreadAttributeList(IntPtr lpAttributeList, int dwAttributeCount, int dwFlags, ref IntPtr lpSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool UpdateProcThreadAttribute(
            IntPtr lpAttributeList,
            uint dwFlags,
            IntPtr Attribute,
            IntPtr lpValue,
            IntPtr cbSize,
            IntPtr lpPreviousValue,
            IntPtr lpReturnSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern void DeleteProcThreadAttributeList(IntPtr lpAttributeList);

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool CreateProcessAsUserW(
            IntPtr hToken,
            string lpApplicationName,
            StringBuilder lpCommandLine,
            IntPtr lpProcessAttributes,
            IntPtr lpThreadAttributes,
            [MarshalAs(UnmanagedType.Bool)] bool bInheritHandles,
            uint dwCreationFlags,
            IntPtr lpEnvironment,
            string lpCurrentDirectory,
            ref STARTUPINFOEXW lpStartupInfo,
            out PROCESS_INFORMATION lpProcessInformation);

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern IntPtr CreateJobObjectW(IntPtr lpJobAttributes, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetInformationJobObject(IntPtr hJob, int JobObjectInfoClass, IntPtr lpJobObjectInfo, int cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool TerminateJobObject(IntPtr hJob, uint uExitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern uint ResumeThread(IntPtr hThread);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetExitCodeProcess(IntPtr hProcess, out uint lpExitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool ReadFile(IntPtr hFile, byte[] lpBuffer, uint nNumberOfBytesToRead, out uint lpNumberOfBytesRead, IntPtr lpOverlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool CloseHandle(IntPtr hObject);
    }

    internal static class Program
    {
        private static int Main(string[] args)
        {
            if (args.Length < 1)
            {
                Console.Error.WriteLine("Usage: mvryks-win-isolate.exe <acl|spawn> ...");
                return 2;
            }

            string mode = args[0];
            try
            {
                if (mode == "acl")
                {
                    if (args.Length < 3)
                    {
                        Console.Error.WriteLine("Usage: mvryks-win-isolate.exe acl <sid> <specFile>");
                        return 2;
                    }
                    return RunAcl(args[1], args[2]);
                }
                if (mode == "spawn")
                {
                    if (args.Length < 2)
                    {
                        Console.Error.WriteLine("Usage: mvryks-win-isolate.exe spawn <specFile>");
                        return 2;
                    }
                    return RunSpawn(args[1]);
                }
                Console.Error.WriteLine("Unknown mode: " + mode);
                return 2;
            }
            catch (Win32Exception ex)
            {
                Console.Error.WriteLine("[mvryks-win-isolate] Win32(" + ex.NativeErrorCode + "): " + ex.Message + " - " + new Win32Exception(ex.NativeErrorCode).Message);
                return 1;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[mvryks-win-isolate] " + ex.Message);
                return 1;
            }
        }

        private static int RunAcl(string sidString, string specFile)
        {
            SecurityIdentifier sid = new SecurityIdentifier(sidString);
            string[] lines = File.ReadAllLines(specFile, Encoding.UTF8);
            foreach (string rawLine in lines)
            {
                string line = rawLine.Trim();
                if (line.Length == 0) continue;
                int sep = line.IndexOf('|');
                if (sep <= 0) continue;
                string accessMode = line.Substring(0, sep).Trim().ToLowerInvariant();
                string targetPath = line.Substring(sep + 1).Trim();
                if (!Directory.Exists(targetPath) && !File.Exists(targetPath)) continue;

                bool isDeny = accessMode == "deny" || accessMode == "deny-single";
                FileSystemRights rights;
                if (isDeny)
                {
                    rights = FileSystemRights.FullControl;
                }
                else if (accessMode == "rw" || accessMode == "rw-single")
                {
                    rights = FileSystemRights.Modify | FileSystemRights.Synchronize;
                }
                else if (accessMode == "ro" || accessMode == "ro-single")
                {
                    rights = FileSystemRights.Read | FileSystemRights.Synchronize;
                }
                else
                {
                    rights = FileSystemRights.ReadAndExecute | FileSystemRights.Synchronize;
                }

                bool recursive = accessMode == "rw" || accessMode == "rx" || accessMode == "ro" || accessMode == "deny";
                AccessControlType aceType = isDeny ? AccessControlType.Deny : AccessControlType.Allow;
                SecurityIdentifier targetSid = isDeny ? new SecurityIdentifier("S-1-5-12") : sid;

                if (Directory.Exists(targetPath))
                {
                    DirectoryInfo di = new DirectoryInfo(targetPath);
                    DirectorySecurity ds = di.GetAccessControl();
                    InheritanceFlags inherit = recursive
                        ? (InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit)
                        : InheritanceFlags.None;
                    FileSystemAccessRule rule = new FileSystemAccessRule(
                        targetSid,
                        rights,
                        inherit,
                        PropagationFlags.None,
                        aceType);
                    ds.SetAccessRule(rule);
                    di.SetAccessControl(ds);
                }
                else if (File.Exists(targetPath))
                {
                    FileInfo fi = new FileInfo(targetPath);
                    FileSecurity fs = fi.GetAccessControl();
                    FileSystemAccessRule rule = new FileSystemAccessRule(
                        targetSid,
                        rights,
                        aceType);
                    fs.SetAccessRule(rule);
                    fi.SetAccessControl(fs);
                }
            }
            return 0;
        }

        private static string QuoteArg(string arg)
        {
            if (arg.Length == 0) return "\"\"";
            bool needsQuotes = false;
            for (int i = 0; i < arg.Length; i++)
            {
                char c = arg[i];
                if (c == ' ' || c == '\t' || c == '"')
                {
                    needsQuotes = true;
                    break;
                }
            }
            if (!needsQuotes) return arg;

            StringBuilder sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            for (int i = 0; i < arg.Length; i++)
            {
                char c = arg[i];
                if (c == '\\')
                {
                    backslashes++;
                }
                else if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                }
                else
                {
                    if (backslashes > 0)
                    {
                        sb.Append('\\', backslashes);
                        backslashes = 0;
                    }
                    sb.Append(c);
                }
            }
            if (backslashes > 0)
            {
                sb.Append('\\', backslashes * 2);
            }
            sb.Append('"');
            return sb.ToString();
        }

        private static int RunSpawn(string specFile)
        {
            string exePath = null;
            string cwd = null;
            string workerSid = null;
            int maxProcesses = 0;
            List<string> childArgs = new List<string>();
            List<string> envVars = new List<string>();

            string[] lines = File.ReadAllLines(specFile, Encoding.UTF8);
            foreach (string rawLine in lines)
            {
                if (rawLine.Length == 0) continue;
                int eq = rawLine.IndexOf('=');
                if (eq <= 0) continue;
                string key = rawLine.Substring(0, eq);
                string val = rawLine.Substring(eq + 1);
                if (key == "EXE") exePath = val;
                else if (key == "CWD") cwd = val;
                else if (key == "SID") workerSid = val;
                else if (key == "MAX_PROCESSES") int.TryParse(val, out maxProcesses);
                else if (key == "ARG_B64") childArgs.Add(Encoding.UTF8.GetString(Convert.FromBase64String(val)));
                else if (key == "ENV_B64") envVars.Add(Encoding.UTF8.GetString(Convert.FromBase64String(val)));
            }

            try { File.Delete(specFile); } catch { }

            if (string.IsNullOrEmpty(exePath) || string.IsNullOrEmpty(cwd) || string.IsNullOrEmpty(workerSid))
            {
                Console.Error.WriteLine("Spec missing EXE, CWD, or SID");
                return 2;
            }

            IntPtr currentToken = IntPtr.Zero;
            IntPtr restrictedToken = IntPtr.Zero;
            IntPtr pWorkerSid = IntPtr.Zero;
            IntPtr pUsersSid = IntPtr.Zero;
            IntPtr pEveryoneSid = IntPtr.Zero;
            IntPtr pRestrictedSid = IntPtr.Zero;
            IntPtr logonBuf = IntPtr.Zero;
            IntPtr hJob = IntPtr.Zero;
            IntPtr hStdInNull = IntPtr.Zero;
            IntPtr hOutRead = IntPtr.Zero;
            IntPtr hOutWrite = IntPtr.Zero;
            IntPtr hErrRead = IntPtr.Zero;
            IntPtr hErrWrite = IntPtr.Zero;
            IntPtr attrList = IntPtr.Zero;
            IntPtr handleListPtr = IntPtr.Zero;
            IntPtr envBlock = IntPtr.Zero;
            Native.PROCESS_INFORMATION pi = new Native.PROCESS_INFORMATION();

            try
            {
                if (!Native.OpenProcessToken(Native.GetCurrentProcess(), Native.TOKEN_ALL_ACCESS_RESTRICTED, out currentToken))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "OpenProcessToken failed");
                }

                int logonLen = 0;
                Native.GetTokenInformation(currentToken, 28, IntPtr.Zero, 0, out logonLen);
                IntPtr pLogonSid = IntPtr.Zero;
                if (logonLen > 0)
                {
                    logonBuf = Marshal.AllocHGlobal(logonLen);
                    if (Native.GetTokenInformation(currentToken, 28, logonBuf, logonLen, out logonLen))
                    {
                        int count = Marshal.ReadInt32(logonBuf);
                        if (count > 0)
                        {
                            pLogonSid = Marshal.ReadIntPtr(logonBuf, IntPtr.Size);
                        }
                    }
                }

                if (!Native.ConvertStringSidToSidW(workerSid, out pWorkerSid))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSidToSidW(workerSid) failed");
                }
                if (!Native.ConvertStringSidToSidW("S-1-5-32-545", out pUsersSid))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSidToSidW(S-1-5-32-545) failed");
                }
                if (!Native.ConvertStringSidToSidW("S-1-1-0", out pEveryoneSid))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSidToSidW(S-1-1-0) failed");
                }
                if (!Native.ConvertStringSidToSidW("S-1-5-12", out pRestrictedSid))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSidToSidW(S-1-5-12) failed");
                }

                List<Native.SID_AND_ATTRIBUTES> restrictList = new List<Native.SID_AND_ATTRIBUTES>();
                restrictList.Add(new Native.SID_AND_ATTRIBUTES { Sid = pWorkerSid, Attributes = 0 });
                restrictList.Add(new Native.SID_AND_ATTRIBUTES { Sid = pUsersSid, Attributes = 0 });
                restrictList.Add(new Native.SID_AND_ATTRIBUTES { Sid = pEveryoneSid, Attributes = 0 });
                restrictList.Add(new Native.SID_AND_ATTRIBUTES { Sid = pRestrictedSid, Attributes = 0 });
                if (pLogonSid != IntPtr.Zero)
                {
                    restrictList.Add(new Native.SID_AND_ATTRIBUTES { Sid = pLogonSid, Attributes = 0 });
                }

                if (!Native.CreateRestrictedToken(
                    currentToken,
                    Native.DISABLE_MAX_PRIVILEGE,
                    0,
                    null,
                    0,
                    IntPtr.Zero,
                    (uint)restrictList.Count,
                    restrictList.ToArray(),
                    out restrictedToken))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateRestrictedToken failed");
                }

                hJob = Native.CreateJobObjectW(IntPtr.Zero, null);
                if (hJob == IntPtr.Zero)
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateJobObjectW failed");
                }

                Native.JOBOBJECT_EXTENDED_LIMIT_INFORMATION jobInfo = new Native.JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
                jobInfo.BasicLimitInformation.LimitFlags = Native.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                if (maxProcesses > 0)
                {
                    jobInfo.BasicLimitInformation.LimitFlags |= Native.JOB_OBJECT_LIMIT_ACTIVE_PROCESS;
                    jobInfo.BasicLimitInformation.ActiveProcessLimit = (uint)maxProcesses;
                }
                int jobInfoSize = Marshal.SizeOf(typeof(Native.JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
                IntPtr jobInfoPtr = Marshal.AllocHGlobal(jobInfoSize);
                try
                {
                    Marshal.StructureToPtr(jobInfo, jobInfoPtr, false);
                    if (!Native.SetInformationJobObject(hJob, Native.JobObjectExtendedLimitInformation, jobInfoPtr, jobInfoSize))
                    {
                        throw new Win32Exception(Marshal.GetLastWin32Error(), "SetInformationJobObject failed");
                    }
                }
                finally
                {
                    Marshal.FreeHGlobal(jobInfoPtr);
                }

                Native.SECURITY_ATTRIBUTES saInherit = new Native.SECURITY_ATTRIBUTES
                {
                    nLength = Marshal.SizeOf(typeof(Native.SECURITY_ATTRIBUTES)),
                    lpSecurityDescriptor = IntPtr.Zero,
                    bInheritHandle = true
                };

                if (!Native.CreatePipe(out hOutRead, out hOutWrite, ref saInherit, 0))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "CreatePipe(stdout) failed");
                }
                Native.SetHandleInformation(hOutRead, Native.HANDLE_FLAG_INHERIT, 0);

                if (!Native.CreatePipe(out hErrRead, out hErrWrite, ref saInherit, 0))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "CreatePipe(stderr) failed");
                }
                Native.SetHandleInformation(hErrRead, Native.HANDLE_FLAG_INHERIT, 0);

                hStdInNull = Native.CreateFileW(
                    "NUL",
                    Native.GENERIC_READ,
                    Native.FILE_SHARE_READ | Native.FILE_SHARE_WRITE,
                    ref saInherit,
                    Native.OPEN_EXISTING,
                    0,
                    IntPtr.Zero);

                IntPtr[] inheritedHandles = hStdInNull != IntPtr.Zero && hStdInNull != new IntPtr(-1)
                    ? new IntPtr[] { hStdInNull, hOutWrite, hErrWrite }
                    : new IntPtr[] { hOutWrite, hErrWrite };

                IntPtr attrSize = IntPtr.Zero;
                Native.InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref attrSize);
                attrList = Marshal.AllocHGlobal(attrSize);
                if (!Native.InitializeProcThreadAttributeList(attrList, 1, 0, ref attrSize))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "InitializeProcThreadAttributeList failed");
                }

                int handleBytes = inheritedHandles.Length * IntPtr.Size;
                handleListPtr = Marshal.AllocHGlobal(handleBytes);
                for (int i = 0; i < inheritedHandles.Length; i++)
                {
                    Marshal.WriteIntPtr(handleListPtr, i * IntPtr.Size, inheritedHandles[i]);
                }

                if (!Native.UpdateProcThreadAttribute(
                    attrList,
                    0,
                    Native.PROC_THREAD_ATTRIBUTE_HANDLE_LIST,
                    handleListPtr,
                    new IntPtr(handleBytes),
                    IntPtr.Zero,
                    IntPtr.Zero))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "UpdateProcThreadAttribute failed");
                }

                StringBuilder envSb = new StringBuilder();
                foreach (string entry in envVars)
                {
                    envSb.Append(entry);
                    envSb.Append('\0');
                }
                envSb.Append('\0');
                envBlock = Marshal.StringToHGlobalUni(envSb.ToString());

                StringBuilder cmdLine = new StringBuilder();
                cmdLine.Append(QuoteArg(exePath));
                foreach (string arg in childArgs)
                {
                    cmdLine.Append(' ');
                    cmdLine.Append(QuoteArg(arg));
                }

                Native.STARTUPINFOEXW siEx = new Native.STARTUPINFOEXW();
                siEx.StartupInfo.cb = Marshal.SizeOf(typeof(Native.STARTUPINFOEXW));
                siEx.StartupInfo.dwFlags = Native.STARTF_USESTDHANDLES;
                siEx.StartupInfo.hStdInput = hStdInNull != new IntPtr(-1) ? hStdInNull : IntPtr.Zero;
                siEx.StartupInfo.hStdOutput = hOutWrite;
                siEx.StartupInfo.hStdError = hErrWrite;
                siEx.lpAttributeList = attrList;

                uint creationFlags =
                    Native.CREATE_SUSPENDED |
                    Native.CREATE_UNICODE_ENVIRONMENT |
                    Native.DETACHED_PROCESS |
                    Native.EXTENDED_STARTUPINFO_PRESENT;

                if (!Native.CreateProcessAsUserW(
                    restrictedToken,
                    exePath,
                    cmdLine,
                    IntPtr.Zero,
                    IntPtr.Zero,
                    true,
                    creationFlags,
                    envBlock,
                    cwd,
                    ref siEx,
                    out pi))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateProcessAsUserW failed");
                }

                // Close parent copies of child pipe ends immediately so ReadFile sees EOF on child exit
                Native.CloseHandle(hOutWrite);
                hOutWrite = IntPtr.Zero;
                Native.CloseHandle(hErrWrite);
                hErrWrite = IntPtr.Zero;
                if (hStdInNull != IntPtr.Zero && hStdInNull != new IntPtr(-1))
                {
                    Native.CloseHandle(hStdInNull);
                    hStdInNull = IntPtr.Zero;
                }

                if (!Native.AssignProcessToJobObject(hJob, pi.hProcess))
                {
                    int err = Marshal.GetLastWin32Error();
                    Native.TerminateJobObject(hJob, 1);
                    throw new Win32Exception(err, "AssignProcessToJobObject failed");
                }

                Native.ResumeThread(pi.hThread);
                Native.CloseHandle(pi.hThread);
                pi.hThread = IntPtr.Zero;

                Thread outThread = new Thread(delegate() { PumpPipe(hOutRead, Console.OpenStandardOutput()); });
                Thread errThread = new Thread(delegate() { PumpPipe(hErrRead, Console.OpenStandardError()); });
                outThread.IsBackground = true;
                errThread.IsBackground = true;
                outThread.Start();
                errThread.Start();

                Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs e)
                {
                    e.Cancel = true;
                    try { Native.TerminateJobObject(hJob, 1); } catch { }
                };

                Native.WaitForSingleObject(pi.hProcess, Native.INFINITE);
                outThread.Join(2000);
                errThread.Join(2000);

                uint exitCode = 0;
                Native.GetExitCodeProcess(pi.hProcess, out exitCode);
                return (int)exitCode;
            }
            finally
            {
                if (pi.hThread != IntPtr.Zero) Native.CloseHandle(pi.hThread);
                if (pi.hProcess != IntPtr.Zero) Native.CloseHandle(pi.hProcess);
                if (hJob != IntPtr.Zero) Native.CloseHandle(hJob);
                if (hOutRead != IntPtr.Zero) Native.CloseHandle(hOutRead);
                if (hOutWrite != IntPtr.Zero) Native.CloseHandle(hOutWrite);
                if (hErrRead != IntPtr.Zero) Native.CloseHandle(hErrRead);
                if (hErrWrite != IntPtr.Zero) Native.CloseHandle(hErrWrite);
                if (hStdInNull != IntPtr.Zero && hStdInNull != new IntPtr(-1)) Native.CloseHandle(hStdInNull);
                if (attrList != IntPtr.Zero)
                {
                    Native.DeleteProcThreadAttributeList(attrList);
                    Marshal.FreeHGlobal(attrList);
                }
                if (handleListPtr != IntPtr.Zero) Marshal.FreeHGlobal(handleListPtr);
                if (envBlock != IntPtr.Zero) Marshal.FreeHGlobal(envBlock);
                if (logonBuf != IntPtr.Zero) Marshal.FreeHGlobal(logonBuf);
                if (restrictedToken != IntPtr.Zero) Native.CloseHandle(restrictedToken);
                if (currentToken != IntPtr.Zero) Native.CloseHandle(currentToken);
                if (pWorkerSid != IntPtr.Zero) Native.LocalFree(pWorkerSid);
                if (pUsersSid != IntPtr.Zero) Native.LocalFree(pUsersSid);
                if (pEveryoneSid != IntPtr.Zero) Native.LocalFree(pEveryoneSid);
                if (pRestrictedSid != IntPtr.Zero) Native.LocalFree(pRestrictedSid);
            }
        }

        private static void PumpPipe(IntPtr pipeHandle, Stream target)
        {
            byte[] buffer = new byte[4096];
            uint read;
            while (Native.ReadFile(pipeHandle, buffer, (uint)buffer.Length, out read, IntPtr.Zero) && read > 0)
            {
                target.Write(buffer, 0, (int)read);
                target.Flush();
            }
        }
    }
}
