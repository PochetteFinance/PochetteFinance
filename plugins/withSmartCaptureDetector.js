const { IOSConfig, withXcodeProject } = require('expo/config-plugins');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { resourceName, buildDetector } = require('./smartCaptureDetector');

module.exports = function withSmartCaptureDetector(config) {
  return withXcodeProject(config, mod => {
    const { modResults: project, modRequest } = mod;
    const projectName = IOSConfig.XcodeUtils.getProjectName(modRequest.projectRoot);
    const { uuid } = IOSConfig.XcodeUtils.getApplicationNativeTarget({ project, projectName });
    writeFileSync(join(modRequest.platformProjectRoot, projectName, resourceName), buildDetector(modRequest.projectRoot), 'utf8');
    IOSConfig.XcodeUtils.addResourceFileToGroup({
      filepath: `${projectName}/${resourceName}`, groupName: projectName, project, targetUuid: uuid, isBuildFile: true,
    });
    return mod;
  });
};
