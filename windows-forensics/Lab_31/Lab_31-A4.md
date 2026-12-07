Lab 31-A4 : Rançongiciel : traces de préparation et d'impact [30 min]
===

## Objectifs
* Reproduire sur sa VM, avec les outils d'administration standard, des actions qui laissent **les mêmes traces** que la préparation d'un rançongiciel : suppression d'un cliché instantané, renommage massif de fichiers
* Retrouver ces traces dans le _Prefetch_, les journaux et le journal des USN
* Comprendre sur quels indicateurs reposent les détections de rançongiciels

**Durée** : 30 minutes

Aucun fichier n'est chiffré dans ce lab et aucun outil malveillant n'est utilisé : un rançongiciel détourne justement des commandes d'administration légitimes, et ce sont leurs traces qu'un analyste recherche lors d'un incident.

<details>
<summary>Précautions</summary>
<ul>
  <li>Travailler sur la VM jetable, après un <em>snapshot</em> ;</li>
  <li>Ne supprimer <strong>que</strong> le cliché créé pour le lab, désigné par son identifiant. Ne jamais lancer <code>vssadmin delete shadows /all</code>, <code>wbadmin delete catalog</code> ou <code>bcdedit /set ... recoveryenabled no</code> : ces commandes, typiques des rançongiciels, détruisent les moyens de restauration de la machine ;</li>
  <li>Ne renommer que des <strong>copies</strong> créées pour le lab, dans <code>C:\Demo\LabRancon</code>.</li>
</ul>
</details>

## Préparation
1. Noter l'heure de début du lab (UTC) : elle servira à filtrer les artéfacts.
    <details>
    <summary>Solution</summary>
    <pre>
    $debut = Get-Date ; $debut.ToUniversalTime()
    </pre>
    </details>
2. (Recommandé) Activer, pour la durée du lab, l'audit des créations de processus avec la ligne de commande (événement 4688). _Sysmon_, installé au [Lab 31-A1](Lab_31-A1.md), journalise aussi les créations de processus (Sysmon 1).
    <details>
    <summary>Solution</summary>
    <pre>
    auditpol /set /subcategory:"Process Creation" /success:enable
    reg add HKLM\Software\Microsoft\Windows\CurrentVersion\Policies\System\Audit /v ProcessCreationIncludeCmdLine_Enabled /t REG_DWORD /d 1 /f
    </pre>
    </details>

## Clichés instantanés
1. Lister les clichés existants ([Lab 31-11](Lab_31-11.md)), puis créer un cliché de test de `C:` depuis PowerShell administrateur. Noter son identifiant.
    <details>
    <summary>Astuce</summary>
    Sur un <em>Windows</em> client, <code>vssadmin create shadow</code> n'est pas disponible (réservé à <em>Windows Server</em>) : utiliser la classe WMI <code>Win32_ShadowCopy</code>. La commande <code>wmic shadowcopy</code>, dépréciée, n'est plus installée par défaut sur les versions récentes de <em>Windows 11</em>.
    </details>
    <details>
    <summary>Solution</summary>
    <pre>
    vssadmin list shadows
    $r = Invoke-CimMethod -ClassName Win32_ShadowCopy -MethodName Create -Arguments @{Volume='C:\'}
    $r.ShadowID
    vssadmin list shadows
    </pre>
    </details>
2. Supprimer ce cliché, et lui seul, avec `vssadmin`.
    <details>
    <summary>Solution</summary>
    <pre>
    vssadmin delete shadows /shadow=&lt;ShadowID&gt;
    </pre>
    </details>
3. Créer un second cliché de test, puis le supprimer cette fois par WMI, sans `vssadmin`.
    <details>
    <summary>Solution</summary>
    <pre>
    $r = Invoke-CimMethod -ClassName Win32_ShadowCopy -MethodName Create -Arguments @{Volume='C:\'}
    Get-CimInstance Win32_ShadowCopy | Where-Object ID -eq $r.ShadowID | Remove-CimInstance
    </pre>
    </details>
4. Retrouver les traces des deux suppressions :
    * _Prefetch_ de `vssadmin.exe` ([Lab 31-14](Lab_31-14.md)) : date de dernière exécution, nombre d'exécutions ;
    * créations de processus (4688 ou Sysmon 1) : ligne de commande et processus parent ;
    * journaux _System_ et _Application_ depuis `$debut` : service _Volume Shadow Copy_ (`VSS`), événements du fournisseur `VSS` ;
    * historique PowerShell (`(Get-PSReadLineOption).HistorySavePath`).
    <details>
    <summary>Solution</summary>
    <pre>
    PECmd.exe -f (Get-ChildItem C:\Windows\Prefetch\VSSADMIN.EXE-*.pf).FullName
    Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4688; StartTime=$debut} | Where-Object Message -match 'vssadmin|powershell' | Format-List TimeCreated,Message
    Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Sysmon/Operational'; Id=1; StartTime=$debut} | Where-Object Message -match 'shadow' | Format-List TimeCreated,Message
    Get-WinEvent -FilterHashtable @{LogName='System','Application'; StartTime=$debut} | Where-Object { $_.ProviderName -match 'VSS|Service Control Manager|volsnap' } | Format-Table TimeCreated,ProviderName,Id,Message -Wrap
    </pre>
    </details>
5. Quelle suppression laisse le moins de traces ? Qu'est-ce qu'une détection fondée uniquement sur la ligne de commande `vssadmin delete shadows` ne voit pas ?
    <details>
    <summary>Astuce</summary>
    La suppression par WMI s'exécute dans le processus <code>WmiPrvSE.exe</code> : ni <em>Prefetch</em> de <code>vssadmin.exe</code>, ni création de processus correspondante. Restent l'historique et la journalisation PowerShell (4104 si la journalisation des blocs de script est active), et la disparition du cliché elle-même.
    </details>

## Renommage massif
1. Créer un jeu de 300 petits fichiers de test, puis ajouter à chacun une extension inconnue, comme le ferait un rançongiciel après chiffrement.
    <details>
    <summary>Solution</summary>
    <pre>
    $dir = "C:\Demo\LabRancon\Copies" ; mkdir $dir -Force
    1..300 | ForEach-Object { "Document de test numero $_" | Set-Content "$dir\document_$_.txt" }
    Get-ChildItem $dir -File | Rename-Item -NewName { $_.Name + '.lab31' }
    </pre>
    </details>
2. Collecter le journal des USN et la MFT ([Lab 31-1](Lab_31-1.md), [Lab 31-9](Lab_31-9.md)), puis les traiter avec _MFTECmd_.
    <details>
    <summary>Solution</summary>
    <pre>
    kape.exe --tsource C: --tdest C:\Demo\LabRancon\Collecte --target '$MFT,$J'
    MFTECmd.exe -f 'C:\Demo\LabRancon\Collecte\C\$Extend\$J' -m 'C:\Demo\LabRancon\Collecte\C\$MFT' --csv C:\Demo\LabRancon --csvf usn_rancon.csv
    </pre>
    Commandes pour <em>PowerShell</em> : les apostrophes empêchent l'interprétation de <code>$MFT</code>, <code>$J</code> et <code>$Extend</code> comme des variables (inutiles sous <code>cmd.exe</code>).
    </details>
3. Ouvrir `usn_rancon.csv` dans _Timeline Explorer_ et filtrer sur `C:\Demo\LabRancon`. Quelles raisons (_UpdateReasons_) apparaissent pour chaque fichier (`RenameOldName`, `RenameNewName`) ? Combien de renommages par seconde ? Quelle nouvelle extension domine ?
    <details>
    <summary>Solution</summary>
    <pre>
    $u = Import-Csv C:\Demo\LabRancon\usn_rancon.csv | Where-Object { $_.ParentPath -like '*LabRancon*' -and $_.UpdateReasons -match 'RenameNewName' }
    $u | Group-Object { $_.UpdateTimestamp.Substring(0,19) } | Sort-Object Count -Descending | Select-Object Count,Name -First 5
    $u | Group-Object Extension | Select-Object Count,Name
    </pre>
    </details>
4. Un vrai chiffrement laisserait d'autres raisons dans le journal des USN : lesquelles (`DataOverwrite`, `DataExtend`, `DataTruncation`, ou `FileCreate` puis `FileDelete` si le rançongiciel écrit une copie chiffrée et supprime l'original) ? Quels autres fichiers apparaîtraient en masse dans chaque répertoire (note de rançon) ?

## Nettoyage
<pre>
Remove-Item C:\Demo\LabRancon -Recurse -Force
vssadmin list shadows
auditpol /set /subcategory:"Process Creation" /success:disable
reg delete HKLM\Software\Microsoft\Windows\CurrentVersion\Policies\System\Audit /v ProcessCreationIncludeCmdLine_Enabled /f
</pre>
Vérifier qu'aucun cliché de test ne subsiste et que les clichés antérieurs au lab sont toujours présents. Ne désactiver l'audit que s'il était désactivé avant le lab. À défaut, restaurer le _snapshot_.

## Analyse
1. Relier les traces observées aux techniques ATT&CK : [T1490](https://attack.mitre.org/techniques/T1490/) _Inhibit System Recovery_ et [T1486](https://attack.mitre.org/techniques/T1486/) _Data Encrypted for Impact_ (tactique _Impact_, TA0040), [T1047](https://attack.mitre.org/techniques/T1047/) _Windows Management Instrumentation_ (_Execution_). Quelles autres actions précèdent souvent le chiffrement : arrêt de services ([T1489](https://attack.mitre.org/techniques/T1489/)), désactivation des outils de sécurité ([T1685](https://attack.mitre.org/techniques/T1685/)), effacement des journaux ([T1685.005](https://attack.mitre.org/techniques/T1685/005/), anciennement T1070.001) ?
2. Pourquoi la suppression des clichés est-elle un **signal précoce** précieux, et pourquoi faut-il la détecter par plusieurs moyens (ligne de commande, WMI, disparition des clichés) ?
3. Quels indicateurs du journal des USN permettraient de dater le début du chiffrement et d'identifier le compte ou la machine qui l'a réalisé (renommages en rafale, partages réseau, processus à l'origine) ? Pourquoi le journal des USN peut-il lui-même être tronqué par le volume d'activité d'un chiffrement ?
4. Quelles protections ou détections reposent sur ces indicateurs (fichiers « canaris », dossiers contrôlés de _Microsoft Defender_, alertes sur le nombre de renommages, sauvegardes hors ligne) ?

---
<p style="text-align: center;">
    <span style="float: left;">
        <a href="Lab_31-A3.html">⬅️ Précédent</a>
    </span>
    <span style="float: right;">
        <a href="Lab_31-A5.html">Suivant ➡️</a>
    </span>
    <a href="../">🏠 Accueil du cours</a>
</p>
